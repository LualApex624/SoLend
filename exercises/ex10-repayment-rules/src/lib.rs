//! Exercise 10: the rules of a repayment.
//! Replace `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::MathError;

/// The numbers one repayment reads and changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Loan {
    /// Scaled debt of this position.
    pub scaled_debt: u128,
    /// Scaled debt of every position of the pool, this one included.
    pub total_scaled_debt: u128,
    /// Liquidity tracked by the pool, in base units.
    pub cash: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RepayError {
    ZeroAmount,
    NoDebt,
    DustDebtRemaining,
    Math(MathError),
}

impl From<MathError> for RepayError {
    fn from(error: MathError) -> Self {
        Self::Math(error)
    }
}

/// Books a repayment of up to `offered` base units and returns what the payer must transfer.
/// `loan` is left untouched when an error is returned.
pub fn repay(
    loan: &mut Loan,
    offered: u64,
    borrow_index: u128,
    min_borrow: u64,
) -> Result<u64, RepayError> {
    todo!()
}
