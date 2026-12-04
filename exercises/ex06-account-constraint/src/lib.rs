//! Exercise 06: guard the account closed with an empty lender position.
//! Complete the constraints of `position`, then delete the attribute below.
#![allow(unreachable_code, unused_variables)]

use anchor_lang::prelude::*;

// Same address as the application. Nothing here is ever deployed.
declare_id!("2iGjHE4R6AQgN86vrEeiYaHJqTfCrWe3W77CnmJPVtcz");

pub const LENDER_SEED: &[u8] = b"lender";

/// Reduced to what the exercise needs.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub mint: Pubkey,
}

#[account]
#[derive(InitSpace)]
pub struct LenderPosition {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub shares: u128,
    pub bump: u8,
}

#[error_code]
pub enum SolendError {
    #[msg("The position still holds funds or debt")]
    PositionNotEmpty,
}

#[derive(Accounts)]
pub struct CloseLenderPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub pool: Account<'info, Pool>,
    // Your turn: replace this placeholder with the real constraints.
    #[account(constraint = todo!("write the constraints of this account"))]
    pub position: Account<'info, LenderPosition>,
}
