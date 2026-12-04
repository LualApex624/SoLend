//! Expected values are literals computed apart from the application code.

use ex07_max_borrow::{borrow_limit, Asset, Price};
use solend_math::{MathError, WAD};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;

fn asset(mid: u128, confidence: u128, decimals: u8) -> Asset {
    Asset {
        price: Price { mid, confidence },
        decimals,
    }
}

/// SOL at 150.00 plus or minus 0.15 dollars.
fn sol() -> Asset {
    asset(150 * WAD, 150_000_000_000_000_000, 9)
}

/// USDC at 1.000 plus or minus 0.001 dollars.
fn usdc() -> Asset {
    asset(WAD, WAD / 1_000, 6)
}

#[test]
fn the_walkthrough_borrow_limit() {
    assert_eq!(
        borrow_limit(100 * SOL, &sol(), 7_000, &usdc()),
        Ok(10_479_020_979)
    );
}

#[test]
fn without_confidence_the_limit_uses_the_quoted_prices() {
    assert_eq!(
        borrow_limit(100 * SOL, &asset(150 * WAD, 0, 9), 7_000, &asset(WAD, 0, 6)),
        Ok(10_500 * USDC)
    );
}

#[test]
fn the_exact_collateral_needed_for_8000_usdc() {
    assert_eq!(
        borrow_limit(76_343_009_677, &sol(), 7_000, &usdc()),
        Ok(8_000 * USDC)
    );
}

#[test]
fn one_lamport_less_backs_one_unit_less() {
    assert_eq!(
        borrow_limit(76_343_009_676, &sol(), 7_000, &usdc()),
        Ok(7_999_999_999)
    );
}

#[test]
fn the_roles_of_the_two_tokens_can_be_swapped() {
    // 10 000 USDC of collateral, borrowing SOL.
    assert_eq!(
        borrow_limit(10_000 * USDC, &usdc(), 7_000, &sol()),
        Ok(46_573_426_573)
    );
}

#[test]
fn dust_collateral_is_rounded_down() {
    assert_eq!(borrow_limit(1, &sol(), 7_000, &usdc()), Ok(0));
    assert_eq!(borrow_limit(100, &sol(), 7_000, &usdc()), Ok(10));
}

#[test]
fn a_zero_loan_to_value_backs_nothing() {
    assert_eq!(borrow_limit(100 * SOL, &sol(), 0, &usdc()), Ok(0));
}

#[test]
fn a_confidence_wider_than_the_price_makes_the_collateral_worthless() {
    let foggy = asset(WAD, 2 * WAD, 9);
    assert_eq!(borrow_limit(100 * SOL, &foggy, 7_000, &usdc()), Ok(0));
}

#[test]
fn a_limit_just_above_64_bits_saturates() {
    let collateral = asset(2 * WAD, 0, 0);
    let debt = asset(WAD, 0, 0);
    assert_eq!(
        borrow_limit(u64::MAX, &collateral, 9_000, &debt),
        Ok(u64::MAX)
    );
}

#[test]
fn a_limit_beyond_128_bits_saturates_too() {
    // A debt token worth almost nothing, with twelve decimals.
    let dust = asset(1, 0, 12);
    assert_eq!(borrow_limit(u64::MAX, &sol(), 7_000, &dust), Ok(u64::MAX));
}

#[test]
fn a_debt_without_a_price_is_an_error() {
    assert_eq!(
        borrow_limit(100 * SOL, &sol(), 7_000, &asset(0, 0, 6)),
        Err(MathError::DivisionByZero)
    );
}

#[test]
fn a_debt_price_above_128_bits_is_an_error() {
    assert_eq!(
        borrow_limit(100 * SOL, &sol(), 7_000, &asset(u128::MAX, 1, 6)),
        Err(MathError::Overflow)
    );
}
