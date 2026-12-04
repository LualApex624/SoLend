//! A third party repaying unhealthy debts.

use anchor_lang::prelude::Pubkey;
use anchor_spl::token;
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solana_signer::Signer;

use super::{
    instruction,
    protocol::{PoolKeys, Protocol},
};

pub struct Liquidator {
    pub keypair: Keypair,
    pub debt_token: Pubkey,
    pub collateral_token: Pubkey,
}

impl Protocol {
    pub fn liquidator(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        debt_balance: u64,
    ) -> Liquidator {
        let keypair = self.env.funded_keypair();
        let debt_token =
            self.env
                .create_token_account(debt_pool.mint, keypair.pubkey(), debt_balance);
        let collateral_token = self
            .env
            .create_token_account(collateral.mint, keypair.pubkey(), 0);
        Liquidator {
            keypair,
            debt_token,
            collateral_token,
        }
    }

    pub fn liquidate(
        &mut self,
        collateral: &PoolKeys,
        debt_pool: &PoolKeys,
        position: Pubkey,
        liquidator: &Liquidator,
        max_repay: u64,
        min_collateral_out: u64,
    ) -> TransactionResult {
        let ix = instruction(
            solend::ID,
            solend::accounts::Liquidate {
                liquidator: liquidator.keypair.pubkey(),
                market: self.market,
                collateral_pool: collateral.pool,
                debt_pool: debt_pool.pool,
                position,
                collateral_mint: collateral.mint,
                debt_mint: debt_pool.mint,
                collateral_vault: collateral.collateral_vault,
                liquidity_vault: debt_pool.liquidity_vault,
                liquidator_debt_token: liquidator.debt_token,
                liquidator_collateral_token: liquidator.collateral_token,
                collateral_price: collateral.price,
                debt_price: debt_pool.price,
                token_program: token::ID,
            },
            solend::instruction::Liquidate {
                max_repay,
                min_collateral_out,
            },
        );
        self.env.send(&[ix], &[&liquidator.keypair])
    }
}
