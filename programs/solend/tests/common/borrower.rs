//! Borrow positions and the two pool market of the walkthrough.

use anchor_lang::{prelude::Pubkey, system_program};
use anchor_spl::token;
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solana_signer::Signer;
use solend::state::BorrowPosition;

use super::{
    instruction,
    oracle::dollars,
    protocol::{pda, sol_config, usdc_config, Lender, PoolKeys, Protocol, SOL, USDC},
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
    /// Lender of the 10 000 USDC.
    pub alice: Lender,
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
        alice,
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
            self.borrow(&bob, owed).unwrap();
        }
        bob
    }

    pub fn borrow(&mut self, bob: &Borrower, amount: u64) -> TransactionResult {
        self.protocol.borrow(&self.sol, &self.usdc, bob, amount)
    }

    pub fn repay(&mut self, bob: &Borrower, amount: u64) -> TransactionResult {
        self.protocol.repay(
            &self.usdc,
            bob.position,
            &bob.keypair,
            bob.debt_token,
            amount,
        )
    }

    /// Moves the clock and republishes the walkthrough prices at that time.
    pub fn advance_to_day(&mut self, day: i64) {
        self.protocol.env.set_time(1_000_000 + day * 86_400);
        self.protocol.publish(&self.sol, dollars(150));
        self.protocol.publish(&self.usdc, dollars(1));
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

    pub fn borrow(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        borrower: &Borrower,
        amount: u64,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::Borrow {
                owner: borrower.keypair.pubkey(),
                market: self.market,
                collateral_pool: collateral.pool,
                debt_pool: debt_pool.pool,
                position: borrower.position,
                mint: debt_pool.mint,
                liquidity_vault: debt_pool.liquidity_vault,
                owner_token: borrower.debt_token,
                collateral_price: collateral.price,
                debt_price: debt_pool.price,
                token_program: token::ID,
            },
            solend::instruction::Borrow { amount },
        );
        self.env.send(&[ix], &[&borrower.keypair])
    }

    /// Repays a position from any wallet holding the debt token.
    pub fn repay(
        &mut self,
        debt_pool: &PoolKeys,
        position: Pubkey,
        payer: &Keypair,
        payer_token: Pubkey,
        amount: u64,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::Repay {
                payer: payer.pubkey(),
                debt_pool: debt_pool.pool,
                position,
                mint: debt_pool.mint,
                liquidity_vault: debt_pool.liquidity_vault,
                payer_token,
                token_program: token::ID,
            },
            solend::instruction::Repay { amount },
        );
        self.env.send(&[ix], &[payer])
    }
}
