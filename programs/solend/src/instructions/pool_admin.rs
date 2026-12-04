use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use solend_math::WAD;

use crate::{
    errors::SolendError,
    events::{
        PauseUpdated, PoolInitialized, RateModelUpdated, ReservesCollected, RiskConfigUpdated,
    },
    state::*,
    token::transfer_out,
};

/// Pyth receiver programs whose price updates are verified on chain.
const PYTH_RECEIVERS: [Pubkey; 2] = [
    pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ"),
    pubkey!("rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp"),
];

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(constraint = market.admin == admin.key() @ SolendError::Unauthorized)]
    pub market: Account<'info, Market>,
    /// Typed as a classic SPL Token mint: Token-2022 mints are rejected.
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = admin,
        space = 8 + Pool::INIT_SPACE,
        seeds = [POOL_SEED, market.key().as_ref(), mint.key().as_ref()],
        bump
    )]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        init,
        payer = admin,
        token::mint = mint,
        token::authority = pool,
        seeds = [LIQUIDITY_VAULT_SEED, pool.key().as_ref()],
        bump
    )]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = admin,
        token::mint = mint,
        token::authority = pool,
        seeds = [COLLATERAL_VAULT_SEED, pool.key().as_ref()],
        bump
    )]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_pool(ctx: Context<InitializePool>, config: PoolConfig) -> Result<()> {
    config.risk.validate()?;
    config.rate_model.validate()?;
    let decimals = ctx.accounts.mint.decimals;
    require!(
        decimals <= MAX_MINT_DECIMALS,
        SolendError::UnsupportedMintDecimals
    );
    require!(
        config.price_account != Pubkey::default()
            || PYTH_RECEIVERS.contains(&ctx.accounts.market.oracle_program),
        SolendError::PriceAccountRequired
    );

    ctx.accounts.pool.set_inner(Pool {
        market: ctx.accounts.market.key(),
        mint: ctx.accounts.mint.key(),
        liquidity_vault: ctx.accounts.liquidity_vault.key(),
        collateral_vault: ctx.accounts.collateral_vault.key(),
        price_feed_id: config.price_feed_id,
        price_account: config.price_account,
        decimals,
        paused: 0,
        risk: config.risk,
        rate_model: config.rate_model,
        cash: 0,
        total_scaled_debt: 0,
        borrow_index: WAD,
        reserves_wad: 0,
        total_shares: 0,
        total_collateral: 0,
        last_accrual_ts: Clock::get()?.unix_timestamp,
        last_threshold_decrease_ts: 0,
        bump: ctx.bumps.pool,
    });
    emit!(PoolInitialized {
        market: ctx.accounts.market.key(),
        pool: ctx.accounts.pool.key(),
        mint: ctx.accounts.mint.key(),
    });
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateRateModel<'info> {
    pub admin: Signer<'info>,
    #[account(constraint = market.admin == admin.key() @ SolendError::Unauthorized)]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market)]
    pub pool: Box<Account<'info, Pool>>,
}

pub fn update_rate_model(ctx: Context<UpdateRateModel>, rate_model: RateModel) -> Result<()> {
    rate_model.validate()?;
    let pool = &mut ctx.accounts.pool;
    // The elapsed period belongs to the old model.
    pool.accrue(Clock::get()?.unix_timestamp)?;
    pool.rate_model = rate_model;
    emit!(RateModelUpdated { pool: pool.key() });
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateRiskConfig<'info> {
    pub authority: Signer<'info>,
    #[account(
        constraint = market.is_admin_or_risk(&authority.key()) @ SolendError::Unauthorized
    )]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market)]
    pub pool: Box<Account<'info, Pool>>,
}

pub fn update_risk_config(ctx: Context<UpdateRiskConfig>, risk: RiskConfig) -> Result<()> {
    ctx.accounts
        .pool
        .update_risk(risk, Clock::get()?.unix_timestamp)?;
    emit!(RiskConfigUpdated {
        pool: ctx.accounts.pool.key(),
        ltv_bps: risk.ltv_bps,
        liquidation_threshold_bps: risk.liquidation_threshold_bps,
        liquidation_bonus_bps: risk.liquidation_bonus_bps,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct SetPause<'info> {
    pub authority: Signer<'info>,
    #[account(
        constraint = market.is_admin_or_risk(&authority.key()) @ SolendError::Unauthorized
    )]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market)]
    pub pool: Box<Account<'info, Pool>>,
}

pub fn set_pause(ctx: Context<SetPause>, flags: u8) -> Result<()> {
    require!(flags & !PAUSE_ALL == 0, SolendError::InvalidPauseFlags);
    ctx.accounts.pool.paused = flags;
    emit!(PauseUpdated {
        pool: ctx.accounts.pool.key(),
        flags,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct CollectReserves<'info> {
    pub admin: Signer<'info>,
    #[account(constraint = market.admin == admin.key() @ SolendError::Unauthorized)]
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market, has_one = mint, has_one = liquidity_vault)]
    pub pool: Box<Account<'info, Pool>>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub destination: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn collect_reserves(ctx: Context<CollectReserves>, amount: u64) -> Result<()> {
    ctx.accounts.pool.accrue(Clock::get()?.unix_timestamp)?;
    ctx.accounts.pool.take_reserves(amount)?;
    transfer_out(
        &ctx.accounts.token_program,
        &ctx.accounts.mint,
        &ctx.accounts.liquidity_vault,
        &ctx.accounts.destination,
        &ctx.accounts.pool,
        amount,
    )?;
    emit!(ReservesCollected {
        pool: ctx.accounts.pool.key(),
        amount,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct AccrueInterest<'info> {
    #[account(mut)]
    pub pool: Box<Account<'info, Pool>>,
}

pub fn accrue_interest(ctx: Context<AccrueInterest>) -> Result<()> {
    ctx.accounts.pool.accrue(Clock::get()?.unix_timestamp)
}
