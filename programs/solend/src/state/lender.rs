use anchor_lang::prelude::*;

pub const LENDER_SEED: &[u8] = b"lender";

#[account]
#[derive(InitSpace)]
pub struct LenderPosition {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub shares: u128,
    pub bump: u8,
}
