//! SoLend: educational lending and borrowing on Solana. Unaudited, Devnet only.
use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;
mod token;

use instructions::*;
use state::{PoolConfig, RateModel};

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

    /// Records the next admin, who must accept before gaining any right.
    pub fn propose_admin(ctx: Context<AdminAction>, new_admin: Pubkey) -> Result<()> {
        instructions::propose_admin(ctx, new_admin)
    }

    /// Completes an admin transfer.
    pub fn accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
        instructions::accept_admin(ctx)
    }

    /// Replaces the key allowed to tune risk parameters.
    pub fn set_risk_authority(ctx: Context<AdminAction>, new_risk_authority: Pubkey) -> Result<()> {
        instructions::set_risk_authority(ctx, new_risk_authority)
    }

    /// Creates the pool of one SPL Token mint together with its two vaults.
    pub fn initialize_pool(ctx: Context<InitializePool>, config: PoolConfig) -> Result<()> {
        instructions::initialize_pool(ctx, config)
    }

    /// Replaces the interest rate model after accruing with the previous one.
    pub fn update_rate_model(ctx: Context<UpdateRateModel>, rate_model: RateModel) -> Result<()> {
        instructions::update_rate_model(ctx, rate_model)
    }

    /// Pauses or resumes new deposits, collateral and borrows.
    pub fn set_pause(ctx: Context<SetPause>, flags: u8) -> Result<()> {
        instructions::set_pause(ctx, flags)
    }

    /// Pays accrued protocol reserves to the admin.
    pub fn collect_reserves(ctx: Context<CollectReserves>, amount: u64) -> Result<()> {
        instructions::collect_reserves(ctx, amount)
    }

    /// Brings a pool borrow index up to date. Anyone may call it.
    pub fn accrue_interest(ctx: Context<AccrueInterest>) -> Result<()> {
        instructions::accrue_interest(ctx)
    }

    /// Creates the account that will hold a lender's shares.
    pub fn open_lender_position(ctx: Context<OpenLenderPosition>) -> Result<()> {
        instructions::open_lender_position(ctx)
    }

    /// Lends tokens to a pool in exchange for shares.
    pub fn deposit(ctx: Context<LenderAction>, amount: u64, min_shares_out: u128) -> Result<()> {
        instructions::deposit(ctx, amount, min_shares_out)
    }

    /// Burns shares for their value in tokens.
    pub fn withdraw(ctx: Context<LenderAction>, shares: u128, min_amount_out: u64) -> Result<()> {
        instructions::withdraw(ctx, shares, min_amount_out)
    }

    /// Closes an empty lender position and refunds its rent.
    pub fn close_lender_position(ctx: Context<CloseLenderPosition>) -> Result<()> {
        instructions::close_lender_position(ctx)
    }
}
