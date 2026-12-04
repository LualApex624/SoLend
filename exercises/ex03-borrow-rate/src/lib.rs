//! Exercise 03: the kinked borrow rate. See README.md.
//! Do not call or import `solend_math::rate`.
// Remove this line once the function is written.
#![allow(unused_variables)]

use solend_math::Result;

/// Kinked rate curve. Every field is a WAD number, rates are annual.
#[derive(Debug, Clone, Copy)]
pub struct Curve {
    pub base: u128,
    pub slope1: u128,
    pub slope2: u128,
    pub kink: u128,
}

/// Annual borrow rate for a utilization given as a WAD number.
///
/// The part below the kink and the part above it are rounded up separately.
pub fn borrow_rate(curve: &Curve, utilization: u128) -> Result<u128> {
    todo!()
}
