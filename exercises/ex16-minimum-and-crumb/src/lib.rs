//! Exercise 16: the minimum debt, and what a liquidation may leave behind.
//! Replace every `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::{health::Asset, MathError, WAD};

/// Share of a debt one call may repay while the position is only slightly unhealthy.
pub const CLOSE_FACTOR_BPS: u128 = 5_000;
/// Below this health factor the whole debt may be repaid.
pub const FULL_LIQUIDATION_HEALTH: u128 = WAD / 100 * 95;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refusal {
    DustDebtRemaining,
    DustCollateralRemaining,
    Math(MathError),
}

impl From<MathError> for Refusal {
    fn from(error: MathError) -> Self {
        Self::Math(error)
    }
}

/// What prices the collateral of a liquidation against its debt.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Terms {
    pub collateral_asset: Asset,
    pub debt_asset: Asset,
    pub bonus_bps: u16,
}

/// A liquidation already priced, still to be accepted or refused.
/// `repay` never exceeds `debt`, `seize` never exceeds `collateral`, and neither is zero.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Liquidation {
    /// Debt before the call, interest included, in base units.
    pub debt: u64,
    pub repay: u64,
    /// Collateral of the position before the call, in base units.
    pub collateral: u64,
    pub seize: u64,
    /// Smallest debt the pool currently asks for.
    pub min_borrow: u64,
    pub terms: Terms,
}

/// The minimum that actually binds a position owing `debt`.
pub fn applicable_minimum(debt: u64, min_borrow: u64) -> u64 {
    todo!()
}

/// Rules on a repayment by the borrower that takes the debt from `debt_before` to `debt_after`.
pub fn check_repayment(debt_before: u64, debt_after: u64, min_borrow: u64) -> Result<(), Refusal> {
    todo!()
}

/// Most debt one liquidation may repay on a position whose health factor is below one.
pub fn repayable(debt: u64, health: u128, min_borrow: u64) -> Result<u64, MathError> {
    todo!()
}

/// Debt tokens that buy `collateral` once the bonus is deducted, capped at `u64::MAX`.
pub fn debt_bought_by(collateral: u64, terms: &Terms) -> Result<u64, MathError> {
    todo!()
}

/// Accepts or refuses a liquidation. On success, returns the bad debt to write off.
pub fn settle(liquidation: &Liquidation) -> Result<u64, Refusal> {
    todo!()
}
