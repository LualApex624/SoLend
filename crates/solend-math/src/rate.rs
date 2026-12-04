//! Utilization and the kinked interest rate curve.

use crate::{
    fixed::{bps_to_wad, mul_div, Rounding},
    MathError, Result, BPS, WAD,
};

/// Kinked interest rate curve, every field in the fixed point scale.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RateCurve {
    pub base: u128,
    pub slope1: u128,
    pub slope2: u128,
    pub kink: u128,
}

impl RateCurve {
    pub fn from_bps(base: u32, slope1: u32, slope2: u32, kink: u16) -> Self {
        Self {
            base: bps_to_wad(base),
            slope1: bps_to_wad(slope1),
            slope2: bps_to_wad(slope2),
            kink: bps_to_wad(u32::from(kink)),
        }
    }

    /// Annualized borrow rate for a given utilization.
    pub fn borrow_rate(&self, utilization: u128) -> Result<u128> {
        let below = mul_div(utilization.min(self.kink), self.slope1, WAD, Rounding::Up)?;
        let excess = utilization.saturating_sub(self.kink);
        let above = mul_div(excess, self.slope2, WAD, Rounding::Up)?;
        self.base
            .checked_add(below)
            .and_then(|rate| rate.checked_add(above))
            .ok_or(MathError::Overflow)
    }
}

/// `borrows / (cash + borrows)`, zero for an empty pool.
pub fn utilization(cash: u64, borrows: u64) -> Result<u128> {
    if borrows == 0 {
        return Ok(0);
    }
    let total = u128::from(cash) + u128::from(borrows);
    mul_div(u128::from(borrows), WAD, total, Rounding::Up)
}

/// Rate earned by lenders: borrow interest spread over the pool, minus reserves.
pub fn supply_rate(borrow_rate: u128, utilization: u128, reserve_factor_bps: u16) -> Result<u128> {
    let gross = mul_div(borrow_rate, utilization, WAD, Rounding::Down)?;
    let lender_share = BPS.saturating_sub(u128::from(reserve_factor_bps));
    mul_div(gross, lender_share, BPS, Rounding::Down)
}
