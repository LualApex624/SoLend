use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    errors::SolendError,
    events::{CollateralDeposited, CollateralWithdrawn},
    solvency::require_within_borrow_limit,
    state::*,
    token::{transfer_in, transfer_out},
};

#[derive(Accounts)]
pub struct DepositCollateral<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = mint, has_one = collateral_vault)]
    pub collateral_pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [
            BORROW_SEED,
            collateral_pool.key().as_ref(),
            position.debt_pool.as_ref(),
            owner.key().as_ref()
        ],
        bump = position.bump
    )]
    pub position: Account<'info, BorrowPosition>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn deposit_collateral(ctx: Context<DepositCollateral>, amount: u64) -> Result<()> {
    let accounts = ctx.accounts;
    accounts
        .collateral_pool
        .lock_collateral(&mut accounts.position, amount)?;
    transfer_in(
        &accounts.token_program,
        &accounts.mint,
        &accounts.owner_token,
        &accounts.collateral_vault,
        &accounts.owner,
        amount,
    )?;
    emit!(CollateralDeposited {
        pool: accounts.collateral_pool.key(),
        position: accounts.position.key(),
        amount,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct WithdrawCollateral<'info> {
    pub owner: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(mut, has_one = market, has_one = mint, has_one = collateral_vault)]
    pub collateral_pool: Box<Account<'info, Pool>>,
    #[account(mut, has_one = market)]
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
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = mint)]
    pub owner_token: Box<Account<'info, TokenAccount>>,
    /// CHECK: validated by `oracle::load_asset`, only read when there is debt.
    pub collateral_price: Option<UncheckedAccount<'info>>,
    /// CHECK: validated by `oracle::load_asset`, only read when there is debt.
    pub debt_price: Option<UncheckedAccount<'info>>,
    pub token_program: Program<'info, Token>,
}

pub fn withdraw_collateral(ctx: Context<WithdrawCollateral>, amount: u64) -> Result<()> {
    let accounts = ctx.accounts;
    accounts
        .collateral_pool
        .release_collateral(&mut accounts.position, amount)?;
    // Without debt the collateral is the owner's alone: no oracle may hold it back.
    if accounts.position.scaled_debt > 0 {
        let (Some(collateral_price), Some(debt_price)) =
            (&accounts.collateral_price, &accounts.debt_price)
        else {
            return err!(SolendError::MissingOracleAccounts);
        };
        let now = Clock::get()?.unix_timestamp;
        accounts.debt_pool.accrue(now)?;
        require_within_borrow_limit(
            &accounts.market,
            &accounts.position,
            &accounts.collateral_pool,
            &accounts.debt_pool,
            collateral_price,
            debt_price,
            now,
        )?;
    }
    transfer_out(
        &accounts.token_program,
        &accounts.mint,
        &accounts.collateral_vault,
        &accounts.owner_token,
        &accounts.collateral_pool,
        amount,
    )?;
    emit!(CollateralWithdrawn {
        pool: accounts.collateral_pool.key(),
        position: accounts.position.key(),
        amount,
    });
    Ok(())
}
