//! Borrow positions and the two pool market of the walkthrough.

use anchor_lang::{prelude::Pubkey, system_program, AccountSerialize};
use anchor_spl::token;
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solana_signer::Signer;
use solend::state::{BorrowPosition, Pool};
use solend_math::{debt, WAD};

use super::{
    instruction,
    oracle::dollars,
    protocol::{pda, sol_config, usdc_config, PoolKeys, Protocol, SOL, USDC},
    Env,
};

pub struct Borrower {
    pub keypair: Keypair,
    pub collateral_token: Pubkey,
    pub debt_token: Pubkey,
    pub position: Pubkey,
}

pub struct Walkthrough {
    pub protocol: Protocol,
    pub usdc: PoolKeys,
    pub sol: PoolKeys,
}

/// A USDC pool holding 10 000 of liquidity and a SOL collateral pool, both priced.
pub fn walkthrough() -> Walkthrough {
    let mut protocol = Protocol::new();
    let usdc = protocol.add_pool(6, usdc_config());
    let sol = protocol.add_pool(9, sol_config());
    let alice = protocol.lender(&usdc, 10_000 * USDC);
    protocol.deposit(&usdc, &alice, 10_000 * USDC).unwrap();
    protocol.publish(&sol, dollars(150));
    protocol.publish(&usdc, dollars(1));
    Walkthrough {
        protocol,
        usdc,
        sol,
    }
}

impl Walkthrough {
    /// A borrower holding 100 SOL of collateral and owing the given USDC.
    pub fn bob(&mut self, owed: u64) -> Borrower {
        let bob = self.protocol.borrower(&self.sol, &self.usdc, 100 * SOL);
        self.protocol
            .deposit_collateral(&self.sol, &bob, 100 * SOL)
            .unwrap();
        if owed > 0 {
            self.protocol.force_debt(&self.usdc, &bob, owed);
        }
        bob
    }

    pub fn withdraw_collateral(&mut self, bob: &Borrower, amount: u64) -> TransactionResult {
        let prices = Some((self.sol.price, self.usdc.price));
        self.protocol
            .withdraw_collateral(&self.sol, &self.usdc, bob, amount, prices)
    }
}

impl Protocol {
    pub fn position_address(
        &self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        owner: &Pubkey,
    ) -> Pubkey {
        pda(&[
            solend::state::BORROW_SEED,
            collateral.pool.as_ref(),
            debt_pool.pool.as_ref(),
            owner.as_ref(),
        ])
    }

    pub fn open_borrow_position(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        owner: &Keypair,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::OpenBorrowPosition {
                owner: owner.pubkey(),
                collateral_pool: collateral.pool,
                debt_pool: debt_pool.pool,
                position: self.position_address(collateral, debt_pool, &owner.pubkey()),
                system_program: system_program::ID,
            },
            solend::instruction::OpenBorrowPosition {},
        );
        self.env.send(&[ix], &[owner])
    }

    pub fn borrower(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        collateral_balance: u64,
    ) -> Borrower {
        let keypair = self.env.funded_keypair();
        let collateral_token =
            self.env
                .create_token_account(collateral.mint, keypair.pubkey(), collateral_balance);
        let debt_token = self
            .env
            .create_token_account(debt_pool.mint, keypair.pubkey(), 0);
        self.open_borrow_position(collateral, debt_pool, &keypair)
            .unwrap();
        let position = self.position_address(collateral, debt_pool, &keypair.pubkey());
        Borrower {
            keypair,
            collateral_token,
            debt_token,
            position,
        }
    }

    pub fn deposit_collateral(
        &mut self,
        collateral: &PoolKeys,
        borrower: &Borrower,
        amount: u64,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::DepositCollateral {
                owner: borrower.keypair.pubkey(),
                collateral_pool: collateral.pool,
                position: borrower.position,
                mint: collateral.mint,
                collateral_vault: collateral.collateral_vault,
                owner_token: borrower.collateral_token,
                token_program: token::ID,
            },
            solend::instruction::DepositCollateral { amount },
        );
        self.env.send(&[ix], &[&borrower.keypair])
    }

    /// `prices` holds the collateral price account, then the debt one.
    pub fn withdraw_collateral(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        borrower: &Borrower,
        amount: u64,
        prices: Option<(Pubkey, Pubkey)>,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::WithdrawCollateral {
                owner: borrower.keypair.pubkey(),
                market: self.market,
                collateral_pool: collateral.pool,
                debt_pool: debt_pool.pool,
                position: borrower.position,
                mint: collateral.mint,
                collateral_vault: collateral.collateral_vault,
                owner_token: borrower.collateral_token,
                collateral_price: prices.map(|pair| pair.0),
                debt_price: prices.map(|pair| pair.1),
                token_program: token::ID,
            },
            solend::instruction::WithdrawCollateral { amount },
        );
        self.env.send(&[ix], &[&borrower.keypair])
    }

    pub fn close_borrow_position(&mut self, borrower: &Borrower) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::CloseBorrowPosition {
                owner: borrower.keypair.pubkey(),
                position: borrower.position,
            },
            solend::instruction::CloseBorrowPosition {},
        );
        self.env.send(&[ix], &[&borrower.keypair])
    }

    pub fn position(&self, borrower: &Borrower) -> BorrowPosition {
        self.env.account(&borrower.position)
    }

    /// Records a debt by writing account state, since `borrow` does not exist yet.
    pub fn force_debt(&mut self, debt_pool: &PoolKeys, borrower: &Borrower, amount: u64) {
        let mut pool: Pool = self.pool(debt_pool);
        let mut position = self.position(borrower);
        let scaled = debt::scaled_debt(amount, pool.borrow_index.max(WAD)).unwrap();
        position.scaled_debt += scaled;
        pool.total_scaled_debt += scaled;
        pool.cash -= amount;
        self.env.rewrite(&debt_pool.pool, &pool);
        self.env.rewrite(&borrower.position, &position);
    }
}

impl Env {
    fn rewrite<T: AccountSerialize>(&mut self, address: &Pubkey, state: &T) {
        let mut account = self.svm.get_account(address).expect("account exists");
        let mut data = Vec::new();
        state.try_serialize(&mut data).unwrap();
        account.data[..data.len()].copy_from_slice(&data);
        self.svm.set_account(*address, account).unwrap();
    }
}
