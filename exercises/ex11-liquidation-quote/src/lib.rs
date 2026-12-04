//! Exercise 11: what a liquidator repays, what they seize and what is lost.
//! Replace `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::{health::Asset, MathError};

/// Share of a debt one call may repay while the position is only slightly unhealthy.
pub const CLOSE_FACTOR_BPS: u128 = 5_000;
/// Below this health factor, in WAD, the whole debt may be repaid.
pub const FULL_LIQUIDATION_HEALTH: u128 = 950_000_000_000_000_000;

#[derive(Debug, Clone, Copy)]
pub struct LiquidationInput {
    /// Current debt, interest included, in base units of the debt token.
    pub debt: u64,
    pub debt_asset: Asset,
    /// Collateral of the position, in base units of the collateral token.
    pub collateral: u64,
    pub collateral_asset: Asset,
    pub threshold_bps: u16,
    pub bonus_bps: u16,
    /// Smallest debt that may remain while some collateral is left.
    pub min_borrow: u64,
    /// Most the liquidator is willing to repay.
    pub max_repay: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiquidationQuote {
    pub repay: u64,
    pub seize: u64,
    /// Debt left with no collateral behind it.
    pub bad_debt: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuoteError {
    PositionHealthy,
    NothingToLiquidate,
    DustDebtRemaining,
    Math(MathError),
}

impl From<MathError> for QuoteError {
    fn from(error: MathError) -> Self {
        Self::Math(error)
    }
}

/// Decides how a liquidation of this position goes.
pub fn quote(input: &LiquidationInput) -> Result<LiquidationQuote, QuoteError> {
    todo!()
}
