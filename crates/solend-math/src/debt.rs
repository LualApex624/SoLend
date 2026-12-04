//! Debts are stored divided by the borrow index, with 18 extra decimals.

use crate::{
    fixed::{mul_div, Rounding},
    MathError, Result, WAD,
};

const SCALED_TIMES_INDEX: u128 = WAD * WAD;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Repayment {
    /// Tokens the payer must transfer.
    pub amount: u64,
    pub scaled_reduction: u128,
}

/// Scaled debt recorded for a new borrow, rounded up.
pub fn scaled_debt(amount: u64, borrow_index: u128) -> Result<u128> {
    mul_div(u128::from(amount) * WAD, WAD, borrow_index, Rounding::Up)
}

/// Tokens currently owed for a scaled debt, rounded up.
pub fn debt_amount(scaled: u128, borrow_index: u128) -> Result<u64> {
    let amount = mul_div(scaled, borrow_index, SCALED_TIMES_INDEX, Rounding::Up)?;
    u64::try_from(amount).map_err(|_| MathError::Overflow)
}

/// Splits an offered payment into what is taken and how much debt it clears.
pub fn repayment(scaled: u128, offered: u64, borrow_index: u128) -> Result<Repayment> {
    let owed = debt_amount(scaled, borrow_index)?;
    if offered >= owed {
        return Ok(Repayment {
            amount: owed,
            scaled_reduction: scaled,
        });
    }
    let reduction = mul_div(u128::from(offered) * WAD, WAD, borrow_index, Rounding::Down)?;
    Ok(Repayment {
        amount: offered,
        scaled_reduction: reduction.min(scaled),
    })
}
