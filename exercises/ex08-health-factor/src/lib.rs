//! Exercise 08: the health factor of a borrow position.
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

/// Health factor in WAD, or `None` when there is no debt.
pub fn health_factor(
    collateral: u64,
    collateral_asset: &Asset,
    threshold_bps: u16,
    debt: u64,
    debt_asset: &Asset,
) -> Result<Option<u128>> {
    todo!()
}
