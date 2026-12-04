//! How much of an unhealthy debt can be repaid and what the liquidator gets for it.

use crate::{
    fixed::{mul_div, Rounding},
    health::{amount_worth, health_factor, value, Asset},
    MathError, BPS, WAD,
};

/// Share of a debt one call may repay while the position is only slightly unhealthy.
pub const CLOSE_FACTOR_BPS: u128 = 5_000;
/// Below this health factor the whole debt may be repaid.
pub const FULL_LIQUIDATION_HEALTH: u128 = WAD / 100 * 95;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiquidationInput {
    pub debt: u64,
    pub debt_asset: Asset,
    pub collateral: u64,
    pub collateral_asset: Asset,
    pub threshold_bps: u16,
    pub bonus_bps: u16,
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

/// Prices both sides at mid: uncertainty alone must not liquidate anyone.
pub fn quote(input: &LiquidationInput) -> Result<LiquidationQuote, QuoteError> {
    let health = health_factor(
        input.collateral,
        &input.collateral_asset,
        input.threshold_bps,
        input.debt,
        &input.debt_asset,
    )?;
    let Some(health) = health.filter(|health| *health < WAD) else {
        return Err(QuoteError::PositionHealthy);
    };

    let mut repay = input.max_repay.min(allowed_repayment(input, health)?);
    let wanted = collateral_for(input, repay)?;
    let seize = match u64::try_from(wanted) {
        Ok(seize) if seize <= input.collateral => seize,
        // Not enough collateral: take it all and pay only what it is worth.
        _ => {
            repay = repay.min(repayment_for_all_collateral(input)?);
            input.collateral
        }
    };
    if repay == 0 || seize == 0 {
        return Err(QuoteError::NothingToLiquidate);
    }

    let remaining = input.debt - repay;
    let bad_debt = if seize == input.collateral {
        remaining
    } else if remaining > 0 && remaining < input.min_borrow {
        return Err(QuoteError::DustDebtRemaining);
    } else {
        0
    };
    Ok(LiquidationQuote {
        repay,
        seize,
        bad_debt,
    })
}

fn allowed_repayment(input: &LiquidationInput, health: u128) -> Result<u64, MathError> {
    let small = input.debt <= input.min_borrow.saturating_mul(2);
    if small || health < FULL_LIQUIDATION_HEALTH {
        return Ok(input.debt);
    }
    let share = mul_div(
        u128::from(input.debt),
        CLOSE_FACTOR_BPS,
        BPS,
        Rounding::Down,
    )?;
    u64::try_from(share).map_err(|_| MathError::Overflow)
}

/// Collateral owed for a repayment, bonus included, rounded against the liquidator.
fn collateral_for(input: &LiquidationInput, repay: u64) -> Result<u128, MathError> {
    let debt = &input.debt_asset;
    let repaid = value(repay, debt.price.mid, debt.decimals, Rounding::Down)?;
    let rewarded = mul_div(repaid, with_bonus(input), BPS, Rounding::Down)?;
    amount_worth(
        rewarded,
        input.collateral_asset.price.mid,
        input.collateral_asset.decimals,
        Rounding::Down,
    )
}

/// Debt tokens that buy the whole collateral once the bonus is deducted.
fn repayment_for_all_collateral(input: &LiquidationInput) -> Result<u64, MathError> {
    let collateral = &input.collateral_asset;
    let worth = value(
        input.collateral,
        collateral.price.mid,
        collateral.decimals,
        Rounding::Up,
    )?;
    let before_bonus = mul_div(worth, BPS, with_bonus(input), Rounding::Up)?;
    let amount = amount_worth(
        before_bonus,
        input.debt_asset.price.mid,
        input.debt_asset.decimals,
        Rounding::Up,
    )?;
    Ok(u64::try_from(amount).unwrap_or(u64::MAX))
}

fn with_bonus(input: &LiquidationInput) -> u128 {
    BPS + u128::from(input.bonus_bps)
}
