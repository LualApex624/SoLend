use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    errors::SolendError,
    events::{Borrowed, Repaid},
    solvency::require_within_borrow_limit,
    state::*,
    token::{transfer_in, transfer_out},
};

#[derive(Accounts)]
pub struct Borrow<'info> {
    pub owner: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(has_one = market)]
    pub collateral_pool: Box<Account<'info, Pool>>,
    #[account(mut, has_one = market, has_one = mint, has_one = liquidity_vault)]
    pub debt_pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [
            BORROW_SEED,
            collateral_pool.key().as_ref(),
            debt_pool.key().as_ref(),
            owner.key().as_ref()
        ],
        bump = position.bump
    )]
    pub position: Account<'info, BorrowPosition>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    /// CHECK: validated by `oracle::load_asset`.
    pub collateral_price: UncheckedAccount<'info>,
    /// CHECK: validated by `oracle::load_asset`.
    pub debt_price: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

pub fn borrow(ctx: Context<Borrow>, amount: u64) -> Result<()> {
    let accounts = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    accounts.debt_pool.accrue(now)?;
    accounts.debt_pool.borrow(&mut accounts.position, amount)?;
    require_within_borrow_limit(
        &accounts.market,
        &accounts.position,
        &accounts.collateral_pool,
        &accounts.debt_pool,
        &accounts.collateral_price,
        &accounts.debt_price,
        now,
    )?;
    transfer_out(
        &accounts.token_program,
        &accounts.mint,
        &accounts.liquidity_vault,
        &accounts.owner_token,
        &accounts.debt_pool,
        amount,
    )?;
    emit!(Borrowed {
        pool: accounts.debt_pool.key(),
        position: accounts.position.key(),
        amount,
    });
    Ok(())
}

/// No market, no price, no pause: getting out of debt has as few conditions as possible.
#[derive(Accounts)]
pub struct Repay<'info> {
    pub payer: Signer<'info>,
    #[account(mut, has_one = mint, has_one = liquidity_vault)]
    pub debt_pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        constraint = position.debt_pool == debt_pool.key() @ SolendError::PoolMismatch
    )]
    pub position: Account<'info, BorrowPosition>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub payer_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn repay(ctx: Context<Repay>, amount: u64) -> Result<()> {
    let accounts = ctx.accounts;
    accounts.debt_pool.accrue(Clock::get()?.unix_timestamp)?;
    let paid = accounts.debt_pool.repay(&mut accounts.position, amount)?;
    transfer_in(
        &accounts.token_program,
        &accounts.mint,
        &accounts.payer_token,
        &accounts.liquidity_vault,
        &accounts.payer,
        paid,
    )?;
    emit!(Repaid {
        pool: accounts.debt_pool.key(),
        position: accounts.position.key(),
        payer: accounts.payer.key(),
        amount: paid,
    });
    Ok(())
}
