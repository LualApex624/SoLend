use anchor_lang::prelude::*;

use crate::{errors::SolendError, state::*};

#[derive(Accounts)]
pub struct OpenBorrowPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub collateral_pool: Box<Account<'info, Pool>>,
    #[account(
        constraint = debt_pool.key() != collateral_pool.key() @ SolendError::SamePool,
        constraint = debt_pool.market == collateral_pool.market @ SolendError::PoolMismatch
    )]
    pub debt_pool: Box<Account<'info, Pool>>,
    #[account(
        init,
        payer = owner,
        space = 8 + BorrowPosition::INIT_SPACE,
        seeds = [
            BORROW_SEED,
            collateral_pool.key().as_ref(),
            debt_pool.key().as_ref(),
            owner.key().as_ref()
        ],
        bump
    )]
    pub position: Account<'info, BorrowPosition>,
    pub system_program: Program<'info, System>,
}

pub fn open_borrow_position(ctx: Context<OpenBorrowPosition>) -> Result<()> {
    ctx.accounts.position.set_inner(BorrowPosition {
        market: ctx.accounts.collateral_pool.market,
        owner: ctx.accounts.owner.key(),
        collateral_pool: ctx.accounts.collateral_pool.key(),
        debt_pool: ctx.accounts.debt_pool.key(),
        collateral_amount: 0,
        scaled_debt: 0,
        agreed_min_borrow: 0,
        bump: ctx.bumps.position,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct CloseBorrowPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        close = owner,
        seeds = [
            BORROW_SEED,
            position.collateral_pool.as_ref(),
            position.debt_pool.as_ref(),
            owner.key().as_ref()
        ],
        bump = position.bump,
        constraint = position.collateral_amount == 0 && position.scaled_debt == 0
            @ SolendError::PositionNotEmpty
    )]
    pub position: Account<'info, BorrowPosition>,
}

pub fn close_borrow_position(_ctx: Context<CloseBorrowPosition>) -> Result<()> {
    Ok(())
}
