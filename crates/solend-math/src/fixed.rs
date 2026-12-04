//! The only place where intermediate products leave 128 bits.

use crate::{MathError, Result, BPS, WAD};

#[allow(clippy::all)]
mod wide {
    uint::construct_uint! {
        pub struct U256(4);
    }
}
use wide::U256;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rounding {
    Down,
    Up,
}

/// `a * b / denominator` with a 256 bit intermediate and an explicit rounding.
pub fn mul_div(a: u128, b: u128, denominator: u128, rounding: Rounding) -> Result<u128> {
    if denominator == 0 {
        return Err(MathError::DivisionByZero);
    }
    let product = U256::from(a) * U256::from(b);
    let (mut quotient, remainder) = product.div_mod(U256::from(denominator));
    if rounding == Rounding::Up && !remainder.is_zero() {
        quotient += U256::one();
    }
    if quotient > U256::from(u128::MAX) {
        return Err(MathError::Overflow);
    }
    Ok(quotient.low_u128())
}

/// Converts basis points to the fixed point scale.
pub fn bps_to_wad(bps: u32) -> u128 {
    // At most about 4.3e23, far below the u128 limit.
    u128::from(bps) * (WAD / BPS)
}
