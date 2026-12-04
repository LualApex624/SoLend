//! Index based interest accrual.

use crate::{
    fixed::{mul_div, Rounding},
    MathError, Result, BPS, SECONDS_PER_YEAR, WAD,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Accrual {
    pub borrow_index: u128,
    /// Protocol reserves in base units, with 18 extra decimals.
    pub reserves_wad: u128,
}

/// Applies `elapsed_secs` of simple interest, which compounds from call to call.
pub fn accrue(
    borrow_index: u128,
    total_scaled_debt: u128,
    reserves_wad: u128,
    annual_rate: u128,
    reserve_factor_bps: u16,
    elapsed_secs: u64,
) -> Result<Accrual> {
    let rate_time = annual_rate
        .checked_mul(u128::from(elapsed_secs))
        .ok_or(MathError::Overflow)?;
    let growth = mul_div(
        borrow_index,
        rate_time,
        WAD * SECONDS_PER_YEAR,
        Rounding::Up,
    )?;
    let interest_wad = mul_div(total_scaled_debt, growth, WAD, Rounding::Up)?;
    let to_reserves = mul_div(
        interest_wad,
        u128::from(reserve_factor_bps),
        BPS,
        Rounding::Up,
    )?;
    Ok(Accrual {
        borrow_index: borrow_index
            .checked_add(growth)
            .ok_or(MathError::Overflow)?,
        reserves_wad: reserves_wad
            .checked_add(to_reserves)
            .ok_or(MathError::Overflow)?,
    })
}
