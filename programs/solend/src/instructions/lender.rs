use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    errors::SolendError,
    events::{Deposited, Withdrawn},
    state::*,
    token::{transfer_in, transfer_out},
};

#[derive(Accounts)]
pub struct OpenLenderPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        init,
        payer = owner,
        space = 8 + LenderPosition::INIT_SPACE,
        seeds = [LENDER_SEED, pool.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub position: Account<'info, LenderPosition>,
    pub system_program: Program<'info, System>,
}

pub fn open_lender_position(ctx: Context<OpenLenderPosition>) -> Result<()> {
    ctx.accounts.position.set_inner(LenderPosition {
        pool: ctx.accounts.pool.key(),
        owner: ctx.accounts.owner.key(),
        shares: 0,
        bump: ctx.bumps.position,
    });
    Ok(())
}

/// Accounts shared by deposits and withdrawals.
#[derive(Accounts)]
pub struct LenderAction<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = mint, has_one = liquidity_vault)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [LENDER_SEED, pool.key().as_ref(), owner.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, LenderPosition>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn deposit(ctx: Context<LenderAction>, amount: u64, min_shares_out: u128) -> Result<()> {
    let accounts = ctx.accounts;
    accounts.pool.accrue(Clock::get()?.unix_timestamp)?;
    let shares = accounts
        .pool
        .deposit(&mut accounts.position, amount, min_shares_out)?;
    transfer_in(
        &accounts.token_program,
        &accounts.mint,
        &accounts.owner_token,
        &accounts.liquidity_vault,
        &accounts.owner,
        amount,
    )?;
    emit!(Deposited {
        pool: accounts.pool.key(),
        owner: accounts.owner.key(),
        amount,
        shares,
    });
    Ok(())
}

pub fn withdraw(ctx: Context<LenderAction>, shares: u128, min_amount_out: u64) -> Result<()> {
    let accounts = ctx.accounts;
    accounts.pool.accrue(Clock::get()?.unix_timestamp)?;
    let amount = accounts
        .pool
        .withdraw(&mut accounts.position, shares, min_amount_out)?;
    transfer_out(
        &accounts.token_program,
        &accounts.mint,
        &accounts.liquidity_vault,
        &accounts.owner_token,
        &accounts.pool,
        amount,
    )?;
    emit!(Withdrawn {
        pool: accounts.pool.key(),
        owner: accounts.owner.key(),
        amount,
        shares,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct CloseLenderPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        close = owner,
        seeds = [LENDER_SEED, pool.key().as_ref(), owner.key().as_ref()],
        bump = position.bump,
        constraint = position.shares == 0 @ SolendError::PositionNotEmpty
    )]
    pub position: Account<'info, LenderPosition>,
}

pub fn close_lender_position(_ctx: Context<CloseLenderPosition>) -> Result<()> {
    Ok(())
}
