//! Expected values are literals computed apart from the application code.

use ex09_scaled_debt::{debt_amount, scaled_debt};
use solend_math::{MathError, WAD};

const USDC: u64 = 1_000_000;
/// Borrow index of the walkthrough after 180 days.
const INDEX_AT_DAY_180: u128 = 1_049_315_068_493_150_685;

#[test]
fn at_index_one_the_scaled_debt_is_the_amount_with_18_more_decimals() {
    assert_eq!(
        scaled_debt(8_000 * USDC, WAD),
        Ok(8_000_000_000 * 1_000_000_000_000_000_000)
    );
}

#[test]
fn at_index_one_nothing_has_grown() {
    assert_eq!(debt_amount(8_000_000_000 * WAD, WAD), Ok(8_000 * USDC));
}

#[test]
fn the_walkthrough_debt_after_180_days() {
    assert_eq!(
        debt_amount(8_000_000_000 * WAD, INDEX_AT_DAY_180),
        Ok(8_394_520_548)
    );
}

#[test]
fn a_later_borrow_records_a_smaller_scaled_debt() {
    assert_eq!(
        scaled_debt(100, INDEX_AT_DAY_180),
        Ok(95_300_261_096_605_744_120)
    );
}

#[test]
fn recording_a_debt_rounds_up() {
    assert_eq!(scaled_debt(1, 3 * WAD), Ok(333_333_333_333_333_334));
}

#[test]
fn reading_a_debt_rounds_up() {
    assert_eq!(debt_amount(1, WAD), Ok(1));
}

#[test]
fn rounding_twice_may_cost_the_borrower_one_unit() {
    let scaled = scaled_debt(100, INDEX_AT_DAY_180).unwrap();
    assert_eq!(debt_amount(scaled, INDEX_AT_DAY_180), Ok(101));
}

#[test]
fn a_pool_total_is_rounded_once() {
    // Two borrowers owe 101 each, the pool reads 201 for both together.
    let scaled = scaled_debt(100, INDEX_AT_DAY_180).unwrap();
    assert_eq!(debt_amount(2 * scaled, INDEX_AT_DAY_180), Ok(201));
}

#[test]
fn nothing_borrowed_owes_nothing() {
    assert_eq!(scaled_debt(0, INDEX_AT_DAY_180), Ok(0));
    assert_eq!(debt_amount(0, INDEX_AT_DAY_180), Ok(0));
}

#[test]
fn the_largest_amount_survives_a_round_trip() {
    let scaled = scaled_debt(u64::MAX, WAD).unwrap();
    assert_eq!(scaled, 18_446_744_073_709_551_615_000_000_000_000_000_000);
    assert_eq!(debt_amount(scaled, WAD), Ok(u64::MAX));
}

#[test]
fn a_debt_above_64_bits_is_an_error() {
    assert_eq!(
        debt_amount(u128::from(u64::MAX) * WAD, 2 * WAD),
        Err(MathError::Overflow)
    );
}

#[test]
fn a_scaled_debt_above_128_bits_is_an_error() {
    assert_eq!(scaled_debt(u64::MAX, 1), Err(MathError::Overflow));
}

#[test]
fn an_index_of_zero_is_an_error() {
    assert_eq!(scaled_debt(1, 0), Err(MathError::DivisionByZero));
}
