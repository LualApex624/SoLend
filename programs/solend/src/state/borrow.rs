use anchor_lang::prelude::*;

pub const BORROW_SEED: &[u8] = b"borrow";

/// One collateral asset securing one borrowed asset, isolated from other positions.
#[account]
#[derive(InitSpace)]
pub struct BorrowPosition {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub collateral_pool: Pubkey,
    pub debt_pool: Pubkey,
    pub collateral_amount: u64,
    /// Debt divided by the borrow index, see `solend_math::debt`.
    pub scaled_debt: u128,
    pub bump: u8,
}
