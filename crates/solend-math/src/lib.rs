//! Fixed point finance for SoLend, free of any Solana account logic.
#![forbid(unsafe_code)]

pub mod debt;
pub mod fixed;
pub mod health;
pub mod interest;
pub mod liquidation;
pub mod rate;
pub mod shares;

/// One, in the 18 decimal fixed point scale.
pub const WAD: u128 = 1_000_000_000_000_000_000;
/// One hundred percent, in basis points.
pub const BPS: u128 = 10_000;
pub const SECONDS_PER_YEAR: u128 = 31_536_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MathError {
    Overflow,
    DivisionByZero,
}

pub type Result<T> = core::result::Result<T, MathError>;
