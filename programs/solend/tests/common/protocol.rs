//! A market with pools and users, built through the public instructions.

use anchor_lang::{
    prelude::Pubkey,
    solana_program::{instruction::Instruction, program_option::COption, program_pack::Pack},
    system_program,
};
use anchor_spl::token::{self, spl_token};
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solana_signer::Signer;
use solend::state::{PoolConfig, RateModel, RiskConfig};

use super::{instruction, market_address, Env};

pub const USDC: u64 = 1_000_000;
pub const SOL: u64 = 1_000_000_000;

pub fn usdc_config() -> PoolConfig {
    PoolConfig {
        price_feed_id: [1; 32],
        price_account: Pubkey::default(),
        risk: RiskConfig {
            ltv_bps: 0,
            liquidation_threshold_bps: 0,
            liquidation_bonus_bps: 0,
            supply_cap: 1_000_000_000 * USDC,
            collateral_cap: 0,
            borrow_cap: 1_000_000_000 * USDC,
            min_borrow: 10 * USDC,
            max_price_age_secs: 60,
            max_confidence_bps: 200,
        },
        rate_model: walkthrough_rate_model(),
    }
}

pub fn sol_config() -> PoolConfig {
    PoolConfig {
        price_feed_id: [2; 32],
        price_account: Pubkey::default(),
        risk: RiskConfig {
            ltv_bps: 7_000,
            liquidation_threshold_bps: 8_000,
            liquidation_bonus_bps: 500,
            supply_cap: 1_000_000 * SOL,
            collateral_cap: 1_000_000 * SOL,
            borrow_cap: 1_000_000 * SOL,
            min_borrow: SOL / 10,
            max_price_age_secs: 60,
            max_confidence_bps: 200,
        },
        rate_model: walkthrough_rate_model(),
    }
}

pub fn walkthrough_rate_model() -> RateModel {
    RateModel {
        base_rate_bps: 200,
        slope1_bps: 1_000,
        slope2_bps: 10_000,
        kink_bps: 8_000,
        reserve_factor_bps: 1_000,
    }
}

#[derive(Clone, Copy)]
pub struct PoolKeys {
    pub pool: Pubkey,
    pub mint: Pubkey,
    pub liquidity_vault: Pubkey,
    pub collateral_vault: Pubkey,
    pub price: Pubkey,
    pub feed_id: [u8; 32],
}

pub struct Lender {
    pub keypair: Keypair,
    pub token: Pubkey,
    pub position: Pubkey,
}

pub struct Protocol {
    pub env: Env,
    pub admin: Keypair,
    pub risk: Keypair,
    pub oracle: Keypair,
    pub market: Pubkey,
}

impl Protocol {
    pub fn new() -> Self {
        let mut env = Env::new();
        let admin = env.funded_keypair();
        let risk = env.funded_keypair();
        let oracle = env.funded_keypair();
        env.set_time(1_000_000);
        let market = market_address(&admin.pubkey(), 0);
        let ix = instruction(
            solend::ID,
            solend::accounts::InitializeMarket {
                creator: admin.pubkey(),
                market,
                system_program: system_program::ID,
            },
            solend::instruction::InitializeMarket {
                market_id: 0,
                risk_authority: risk.pubkey(),
                oracle_program: demo_oracle::ID,
            },
        );
        env.send(&[ix], &[&admin]).unwrap();
        Self {
            env,
            admin,
            risk,
            oracle,
            market,
        }
    }

    pub fn pool_keys(&self, mint: Pubkey, feed_id: [u8; 32]) -> PoolKeys {
        let pool = pda(&[
            solend::state::POOL_SEED,
            self.market.as_ref(),
            mint.as_ref(),
        ]);
        PoolKeys {
            pool,
            mint,
            liquidity_vault: pda(&[solend::state::LIQUIDITY_VAULT_SEED, pool.as_ref()]),
            collateral_vault: pda(&[solend::state::COLLATERAL_VAULT_SEED, pool.as_ref()]),
            price: Pubkey::find_program_address(
                &[b"price", self.oracle.pubkey().as_ref(), &feed_id],
                &demo_oracle::ID,
            )
            .0,
            feed_id,
        }
    }

    pub fn initialize_pool_ix(
        &self,
        admin: Pubkey,
        keys: &PoolKeys,
        config: PoolConfig,
    ) -> Instruction {
        instruction(
            solend::ID,
            solend::accounts::InitializePool {
                admin,
                market: self.market,
                mint: keys.mint,
                pool: keys.pool,
                liquidity_vault: keys.liquidity_vault,
                collateral_vault: keys.collateral_vault,
                token_program: token::ID,
                system_program: system_program::ID,
            },
            solend::instruction::InitializePool { config },
        )
    }

    pub fn try_add_pool(
        &mut self,
        decimals: u8,
        mut config: PoolConfig,
    ) -> (PoolKeys, TransactionResult) {
        let mint = self.env.create_mint(decimals);
        let keys = self.pool_keys(mint, config.price_feed_id);
        if config.price_account == Pubkey::default() {
            config.price_account = keys.price;
        }
        let ix = self.initialize_pool_ix(self.admin.pubkey(), &keys, config);
        let result = self.env.send(&[ix], &[&self.admin]);
        (keys, result)
    }

    pub fn add_pool(&mut self, decimals: u8, config: PoolConfig) -> PoolKeys {
        let (keys, result) = self.try_add_pool(decimals, config);
        result.unwrap();
        keys
    }

    pub fn pool(&self, keys: &PoolKeys) -> solend::state::Pool {
        self.env.account(&keys.pool)
    }

    pub fn lender(&mut self, keys: &PoolKeys, balance: u64) -> Lender {
        let keypair = self.env.funded_keypair();
        let token = self
            .env
            .create_token_account(keys.mint, keypair.pubkey(), balance);
        let position = pda(&[
            solend::state::LENDER_SEED,
            keys.pool.as_ref(),
            keypair.pubkey().as_ref(),
        ]);
        let ix = instruction(
            solend::ID,
            solend::accounts::OpenLenderPosition {
                owner: keypair.pubkey(),
                pool: keys.pool,
                position,
                system_program: system_program::ID,
            },
            solend::instruction::OpenLenderPosition {},
        );
        self.env.send(&[ix], &[&keypair]).unwrap();
        Lender {
            keypair,
            token,
            position,
        }
    }

    fn lender_accounts(&self, keys: &PoolKeys, lender: &Lender) -> solend::accounts::LenderAction {
        solend::accounts::LenderAction {
            owner: lender.keypair.pubkey(),
            pool: keys.pool,
            position: lender.position,
            mint: keys.mint,
            liquidity_vault: keys.liquidity_vault,
            owner_token: lender.token,
            token_program: token::ID,
        }
    }

    pub fn deposit(&mut self, keys: &PoolKeys, lender: &Lender, amount: u64) -> TransactionResult {
        self.deposit_with_minimum(keys, lender, amount, 0)
    }

    pub fn deposit_with_minimum(
        &mut self,
        keys: &PoolKeys,
        lender: &Lender,
        amount: u64,
        min_shares_out: u128,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            self.lender_accounts(keys, lender),
            solend::instruction::Deposit {
                amount,
                min_shares_out,
            },
        );
        self.env.send(&[ix], &[&lender.keypair])
    }

    pub fn withdraw(
        &mut self,
        keys: &PoolKeys,
        lender: &Lender,
        shares: u128,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            self.lender_accounts(keys, lender),
            solend::instruction::Withdraw {
                shares,
                min_amount_out: 0,
            },
        );
        self.env.send(&[ix], &[&lender.keypair])
    }

    pub fn close_lender(&mut self, keys: &PoolKeys, lender: &Lender) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::CloseLenderPosition {
                owner: lender.keypair.pubkey(),
                pool: keys.pool,
                position: lender.position,
            },
            solend::instruction::CloseLenderPosition {},
        );
        self.env.send(&[ix], &[&lender.keypair])
    }

    pub fn update_rate_model(
        &mut self,
        keys: &PoolKeys,
        rate_model: RateModel,
        signer: &Keypair,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::UpdateRateModel {
                admin: signer.pubkey(),
                market: self.market,
                pool: keys.pool,
            },
            solend::instruction::UpdateRateModel { rate_model },
        );
        self.env.send(&[ix], &[signer])
    }

    pub fn update_risk(
        &mut self,
        keys: &PoolKeys,
        risk: RiskConfig,
        signer: &Keypair,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::UpdateRiskConfig {
                authority: signer.pubkey(),
                market: self.market,
                pool: keys.pool,
            },
            solend::instruction::UpdateRiskConfig { risk },
        );
        self.env.send(&[ix], &[signer])
    }

    /// The risk authority changes only the smallest debt of a pool.
    pub fn set_min_borrow(&mut self, keys: &PoolKeys, min_borrow: u64) {
        let risk = RiskConfig {
            min_borrow,
            ..self.pool(keys).risk
        };
        let signer = self.risk.insecure_clone();
        self.update_risk(keys, risk, &signer).unwrap();
    }

    pub fn collect_reserves(
        &mut self,
        keys: &PoolKeys,
        destination: Pubkey,
        amount: u64,
        signer: &Keypair,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::CollectReserves {
                admin: signer.pubkey(),
                market: self.market,
                pool: keys.pool,
                mint: keys.mint,
                liquidity_vault: keys.liquidity_vault,
                destination,
                token_program: token::ID,
            },
            solend::instruction::CollectReserves { amount },
        );
        self.env.send(&[ix], &[signer])
    }

    pub fn shares(&self, lender: &Lender) -> u128 {
        self.env
            .account::<solend::state::LenderPosition>(&lender.position)
            .shares
    }

    pub fn set_pause(&mut self, keys: &PoolKeys, flags: u8, signer: &Keypair) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::SetPause {
                authority: signer.pubkey(),
                market: self.market,
                pool: keys.pool,
            },
            solend::instruction::SetPause { flags },
        );
        self.env.send(&[ix], &[signer])
    }
}

pub fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &solend::ID).0
}

impl Env {
    pub fn set_time(&mut self, unix_timestamp: i64) {
        let mut clock: anchor_lang::prelude::Clock = self.svm.get_sysvar();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    pub fn now(&self) -> i64 {
        self.svm
            .get_sysvar::<anchor_lang::prelude::Clock>()
            .unix_timestamp
    }

    /// Writes an initialized SPL mint straight into the ledger.
    pub fn create_mint(&mut self, decimals: u8) -> Pubkey {
        let mint = spl_token::state::Mint {
            mint_authority: COption::Some(Pubkey::new_unique()),
            supply: u64::MAX / 2,
            decimals,
            is_initialized: true,
            freeze_authority: COption::None,
        };
        let address = Pubkey::new_unique();
        self.write_token_state(address, mint);
        address
    }

    pub fn create_token_account(&mut self, mint: Pubkey, owner: Pubkey, amount: u64) -> Pubkey {
        let address = Pubkey::new_unique();
        let account = spl_token::state::Account {
            mint,
            owner,
            amount,
            state: spl_token::state::AccountState::Initialized,
            ..Default::default()
        };
        self.write_token_state(address, account);
        address
    }

    pub fn balance(&self, token_account: &Pubkey) -> u64 {
        let account = self.svm.get_account(token_account).expect("token account");
        spl_token::state::Account::unpack(&account.data)
            .unwrap()
            .amount
    }

    /// Mimics a direct transfer into a token account, outside the protocol.
    pub fn donate(&mut self, token_account: &Pubkey, amount: u64) {
        let account = self.svm.get_account(token_account).expect("token account");
        let mut state = spl_token::state::Account::unpack(&account.data).unwrap();
        state.amount += amount;
        self.write_token_state(*token_account, state);
    }

    fn write_token_state<T: Pack>(&mut self, address: Pubkey, state: T) {
        let mut data = vec![0; T::LEN];
        state.pack_into_slice(&mut data);
        let lamports = self.svm.minimum_balance_for_rent_exemption(T::LEN);
        self.svm
            .set_account(
                address,
                solana_account::Account {
                    lamports,
                    data,
                    owner: token::ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }
}
