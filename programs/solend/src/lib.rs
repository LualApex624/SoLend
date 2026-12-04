//! SoLend: educational lending and borrowing on Solana. Unaudited, Devnet only.
use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("2iGjHE4R6AQgN86vrEeiYaHJqTfCrWe3W77CnmJPVtcz");

#[program]
pub mod solend {
    use super::*;

    /// Creates a market and permanently binds it to one oracle program.
    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        market_id: u16,
        risk_authority: Pubkey,
        oracle_program: Pubkey,
    ) -> Result<()> {
        instructions::initialize_market(ctx, market_id, risk_authority, oracle_program)
    }
}
