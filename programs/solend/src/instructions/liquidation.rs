use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use solend_math::{debt, liquidation};

use crate::{
    errors::{quote_error, OrMathError, SolendError},
    events::{BadDebtRealized, Liquidated},
    solvency::load_pair,
    state::*,
    token::{transfer_in, transfer_out},
};

#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub liquidator: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(
        mut,
        has_one = market,
        has_one = collateral_vault,
        constraint = collateral_pool.mint == collateral_mint.key() @ SolendError::PoolMismatch
    )]
    pub collateral_pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        has_one = market,
        has_one = liquidity_vault,
        constraint = debt_pool.mint == debt_mint.key() @ SolendError::PoolMismatch
    )]
    pub debt_pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        constraint = position.collateral_pool == collateral_pool.key()
            && position.debt_pool == debt_pool.key() @ SolendError::PoolMismatch
    )]
    pub position: Box<Account<'info, BorrowPosition>>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    pub debt_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = debt_mint)]
    pub liquidator_debt_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = collateral_mint)]
    pub liquidator_collateral_token: Box<Account<'info, TokenAccount>>,
    /// CHECK: validated by `oracle::load_asset`.
    pub collateral_price: UncheckedAccount<'info>,
    /// CHECK: validated by `oracle::load_asset`.
    pub debt_price: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

pub fn liquidate(ctx: Context<Liquidate>, max_repay: u64, min_collateral_out: u64) -> Result<()> {
    let accounts = ctx.accounts;
    require!(max_repay > 0, SolendError::ZeroAmount);
    require!(accounts.position.scaled_debt > 0, SolendError::NoDebt);
    let now = Clock::get()?.unix_timestamp;
    accounts.debt_pool.accrue(now)?;

    let quote = quote(accounts, max_repay, now)?;
    require!(
        quote.seize >= min_collateral_out,
        SolendError::SlippageExceeded
    );
    accounts
        .debt_pool
        .collect_liquidation(&mut accounts.position, quote.repay)?;
    accounts
        .collateral_pool
        .release_collateral(&mut accounts.position, quote.seize)?;
    if quote.bad_debt > 0 {
        let loss = accounts.debt_pool.write_off(&mut accounts.position)?;
        emit!(BadDebtRealized {
            pool: accounts.debt_pool.key(),
            position: accounts.position.key(),
            amount: loss.amount,
            from_reserves_wad: loss.from_reserves_wad,
        });
    }

    transfer_in(
        &accounts.token_program,
        &accounts.debt_mint,
        &accounts.liquidator_debt_token,
        &accounts.liquidity_vault,
        &accounts.liquidator,
        quote.repay,
    )?;
    transfer_out(
        &accounts.token_program,
        &accounts.collateral_mint,
        &accounts.collateral_vault,
        &accounts.liquidator_collateral_token,
        &accounts.collateral_pool,
        quote.seize,
    )?;
    emit!(Liquidated {
        debt_pool: accounts.debt_pool.key(),
        position: accounts.position.key(),
        liquidator: accounts.liquidator.key(),
        repaid: quote.repay,
        seized: quote.seize,
    });
    Ok(())
}

/// Gathers checked prices and current debt, then lets the math module decide.
fn quote(accounts: &Liquidate, max_repay: u64, now: i64) -> Result<liquidation::LiquidationQuote> {
    let (collateral_asset, debt_asset) = load_pair(
        &accounts.market,
        &accounts.collateral_pool,
        &accounts.debt_pool,
        &accounts.collateral_price,
        &accounts.debt_price,
        now,
    )?;
    let owed = debt::debt_amount(
        accounts.position.scaled_debt,
        accounts.debt_pool.borrow_index,
    )
    .math()?;
    liquidation::quote(&liquidation::LiquidationInput {
        debt: owed,
        debt_asset,
        collateral: accounts.position.collateral_amount,
        collateral_asset,
        threshold_bps: accounts.collateral_pool.risk.liquidation_threshold_bps,
        bonus_bps: accounts.collateral_pool.risk.liquidation_bonus_bps,
        min_borrow: accounts
            .position
            .minimum_debt(accounts.debt_pool.risk.min_borrow),
        max_repay,
    })
    .map_err(quote_error)
}
