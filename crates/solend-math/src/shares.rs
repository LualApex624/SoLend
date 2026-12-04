//! Conversion between pool assets and lender shares.
//! Virtual shares and assets make share price manipulation unprofitable.

use crate::{
    fixed::{mul_div, Rounding},
    MathError, Result,
};

pub const VIRTUAL_SHARES: u128 = 1_000_000;
pub const VIRTUAL_ASSETS: u128 = 1;

/// Shares minted for a deposit, rounded down.
pub fn shares_for_deposit(amount: u64, total_shares: u128, total_assets: u64) -> Result<u128> {
    mul_div(
        u128::from(amount),
        virtual_shares(total_shares)?,
        u128::from(total_assets) + VIRTUAL_ASSETS,
        Rounding::Down,
    )
}

/// Tokens returned for burnt shares, rounded down.
pub fn assets_for_shares(shares: u128, total_shares: u128, total_assets: u64) -> Result<u64> {
    let assets = mul_div(
        shares,
        u128::from(total_assets) + VIRTUAL_ASSETS,
        virtual_shares(total_shares)?,
        Rounding::Down,
    )?;
    u64::try_from(assets).map_err(|_| MathError::Overflow)
}

/// Shares to burn to receive at least `amount`, rounded up.
pub fn shares_for_withdrawal(amount: u64, total_shares: u128, total_assets: u64) -> Result<u128> {
    mul_div(
        u128::from(amount),
        virtual_shares(total_shares)?,
        u128::from(total_assets) + VIRTUAL_ASSETS,
        Rounding::Up,
    )
}

fn virtual_shares(total_shares: u128) -> Result<u128> {
    total_shares
        .checked_add(VIRTUAL_SHARES)
        .ok_or(MathError::Overflow)
}
