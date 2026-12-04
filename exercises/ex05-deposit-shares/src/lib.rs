//! Exercise 05: convert a deposit into pool shares.
//! Replace `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::Result;

/// Added to the share supply inside the formula only. Nobody owns them.
pub const VIRTUAL_SHARES: u128 = 1_000_000;
/// Added to the pool assets inside the formula only.
pub const VIRTUAL_ASSETS: u128 = 1;

/// Shares minted for a deposit of `amount` base units.
pub fn shares_for_deposit(amount: u64, total_shares: u128, total_assets: u64) -> Result<u128> {
    todo!()
}
