//! Dollar valuation, borrow limit and health factor. Dollar values carry 18 decimals.

use crate::{
    fixed::{mul_div, Rounding},
    MathError, Result, BPS, WAD,
};

/// Dollar price of one whole token and the oracle uncertainty around it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Price {
    pub mid: u128,
    pub confidence: u128,
}

impl Price {
    /// Scales an oracle quote, `price * 10^exponent`, to 18 decimals.
    pub fn from_oracle(price: u64, confidence: u64, exponent: i32) -> Result<Self> {
        let scale = exponent
            .checked_add(18)
            .and_then(|digits| u32::try_from(digits).ok())
            .ok_or(MathError::Overflow)?;
        let factor = ten_to(scale)?;
        let scaled = |n: u64| u128::from(n).checked_mul(factor).ok_or(MathError::Overflow);
        Ok(Self {
            mid: scaled(price)?,
            confidence: scaled(confidence)?,
        })
    }

    /// Bottom of the uncertainty range, used to value collateral before taking risk.
    pub fn lower(&self) -> u128 {
        self.mid.saturating_sub(self.confidence)
    }

    /// Top of the uncertainty range, used to value debt before taking risk.
    pub fn upper(&self) -> Result<u128> {
        self.mid
            .checked_add(self.confidence)
            .ok_or(MathError::Overflow)
    }
}

/// What valuation needs to know about a token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Asset {
    pub price: Price,
    pub decimals: u8,
}

/// Dollar value of an amount of base units at a given price.
pub fn value(amount: u64, price: u128, decimals: u8, rounding: Rounding) -> Result<u128> {
    mul_div(
        u128::from(amount),
        price,
        ten_to(u32::from(decimals))?,
        rounding,
    )
}

/// Base units worth a dollar value at a given price, the inverse of `value`.
pub(crate) fn amount_worth(
    dollars: u128,
    price: u128,
    decimals: u8,
    rounding: Rounding,
) -> Result<u128> {
    saturating(mul_div(
        dollars,
        ten_to(u32::from(decimals))?,
        price,
        rounding,
    ))
}

/// Largest debt, in base units, that the collateral backs at this LTV.
/// Both prices are taken at the end of their range that disfavours the borrower.
pub fn borrow_limit(
    collateral: u64,
    collateral_asset: &Asset,
    ltv_bps: u16,
    debt_asset: &Asset,
) -> Result<u64> {
    let worth = value(
        collateral,
        collateral_asset.price.lower(),
        collateral_asset.decimals,
        Rounding::Down,
    )?;
    let max_debt_value = mul_div(worth, u128::from(ltv_bps), BPS, Rounding::Down)?;
    let limit = amount_worth(
        max_debt_value,
        debt_asset.price.upper()?,
        debt_asset.decimals,
        Rounding::Down,
    )?;
    Ok(u64::try_from(limit).unwrap_or(u64::MAX))
}

/// Collateral value times liquidation threshold over debt value, at mid prices.
/// `None` when there is no debt.
pub fn health_factor(
    collateral: u64,
    collateral_asset: &Asset,
    threshold_bps: u16,
    debt: u64,
    debt_asset: &Asset,
) -> Result<Option<u128>> {
    if debt == 0 {
        return Ok(None);
    }
    let worth = value(
        collateral,
        collateral_asset.price.mid,
        collateral_asset.decimals,
        Rounding::Down,
    )?;
    let weighted = mul_div(worth, u128::from(threshold_bps), BPS, Rounding::Down)?;
    let owed = value(
        debt,
        debt_asset.price.mid,
        debt_asset.decimals,
        Rounding::Up,
    )?;
    saturating(mul_div(weighted, WAD, owed, Rounding::Down)).map(Some)
}

fn ten_to(exponent: u32) -> Result<u128> {
    10u128.checked_pow(exponent).ok_or(MathError::Overflow)
}

/// A quotient too large to store is, for a limit or a ratio, as good as unbounded.
fn saturating(quotient: Result<u128>) -> Result<u128> {
    match quotient {
        Err(MathError::Overflow) => Ok(u128::MAX),
        other => other,
    }
}
