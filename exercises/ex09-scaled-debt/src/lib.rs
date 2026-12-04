//! Exercise 09: a debt stored as a scaled amount.
//! Replace `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

use solend_math::Result;

/// Scaled debt recorded for a new borrow of `amount` base units.
/// `borrow_index` is in WAD.
pub fn scaled_debt(amount: u64, borrow_index: u128) -> Result<u128> {
    todo!()
}

/// Base units currently owed for a scaled debt.
pub fn debt_amount(scaled: u128, borrow_index: u128) -> Result<u64> {
    todo!()
}
