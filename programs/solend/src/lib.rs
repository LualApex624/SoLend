//! SoLend: educational lending and borrowing on Solana. Unaudited, Devnet only.
use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
mod oracle;
mod solvency;
pub mod state;
mod token;

use instructions::*;
use state::{PoolConfig, RateModel, RiskConfig};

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

    /// Replaces the risk parameters of a pool within the coded bounds.
    pub fn update_risk_config(ctx: Context<UpdateRiskConfig>, risk: RiskConfig) -> Result<()> {
        instructions::update_risk_config(ctx, risk)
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

    /// Creates the account linking one collateral pool to one debt pool.
    pub fn open_borrow_position(ctx: Context<OpenBorrowPosition>) -> Result<()> {
        instructions::open_borrow_position(ctx)
    }

    /// Locks tokens as security for a borrow position.
    pub fn deposit_collateral(ctx: Context<DepositCollateral>, amount: u64) -> Result<()> {
        instructions::deposit_collateral(ctx, amount)
    }

    /// Releases collateral, as long as the remaining part still covers the debt.
    pub fn withdraw_collateral(ctx: Context<WithdrawCollateral>, amount: u64) -> Result<()> {
        instructions::withdraw_collateral(ctx, amount)
    }

    /// Closes a position without debt or collateral and refunds its rent.
    pub fn close_borrow_position(ctx: Context<CloseBorrowPosition>) -> Result<()> {
        instructions::close_borrow_position(ctx)
    }

    /// Lends tokens to a borrower whose collateral covers the whole debt.
    pub fn borrow(ctx: Context<Borrow>, amount: u64) -> Result<()> {
        instructions::borrow(ctx, amount)
    }

    /// Repays a debt on behalf of anyone. `u64::MAX` repays everything.
    pub fn repay(ctx: Context<Repay>, amount: u64) -> Result<()> {
        instructions::repay(ctx, amount)
    }

    /// Lets anyone repay an unhealthy debt in exchange for collateral and a bonus.
    pub fn liquidate(
        ctx: Context<Liquidate>,
        max_repay: u64,
        min_collateral_out: u64,
    ) -> Result<()> {
        instructions::liquidate(ctx, max_repay, min_collateral_out)
    }
}
