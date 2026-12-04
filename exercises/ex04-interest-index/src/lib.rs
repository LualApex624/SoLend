//! Exercise 04: update of the borrow index. See README.md.
//! Do not call or import `solend_math::interest`.
// Remove this line once the function is written.
#![allow(unused_variables)]

use solend_math::Result;

/// Borrow index after `elapsed_secs` of simple interest at `annual_rate`.
///
/// `borrow_index` and `annual_rate` are WAD numbers.
/// The growth is rounded up once, at the very end.
pub fn next_borrow_index(borrow_index: u128, annual_rate: u128, elapsed_secs: u64) -> Result<u128> {
    todo!()
}
