//! Exercise 07: the largest debt a collateral can back.
//! Replace `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::Result;

/// Dollar price of one whole token and the uncertainty around it, both in WAD.
#[derive(Debug, Clone, Copy)]
pub struct Price {
    pub mid: u128,
    pub confidence: u128,
}

/// What valuation needs to know about a token.
#[derive(Debug, Clone, Copy)]
pub struct Asset {
    pub price: Price,
    pub decimals: u8,
}

/// Largest debt, in base units of the debt token, that the collateral backs.
pub fn borrow_limit(
    collateral: u64,
    collateral_asset: &Asset,
    ltv_bps: u16,
    debt_asset: &Asset,
) -> Result<u64> {
    todo!()
}
