//! Exercise 02: utilization of a lending pool. See README.md.
//! Do not call `solend_math::rate`.
// Remove this line once the function is written.
#![allow(unused_variables)]

use solend_math::Result;

/// Share of the pool that is lent out, as a WAD number, rounded up.
///
/// `cash` and `borrows` are token amounts in base units.
/// A pool without debt has a utilization of zero.
pub fn utilization(cash: u64, borrows: u64) -> Result<u128> {
    todo!()
}
