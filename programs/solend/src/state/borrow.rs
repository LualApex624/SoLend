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
    /// The pool minimum in force at the last borrow.
    pub agreed_min_borrow: u64,
    pub bump: u8,
}

impl BorrowPosition {
    /// The smallest debt this position is held to. The pool may relax what the borrower
    /// agreed to, never tighten it, so raising `min_borrow` reaches new borrowing only.
    pub fn minimum_debt(&self, pool_minimum: u64) -> u64 {
        self.agreed_min_borrow.min(pool_minimum)
    }
}
