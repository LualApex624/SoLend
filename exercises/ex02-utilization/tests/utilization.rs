//! Expected values are literals computed apart from the application code.

use ex02_utilization::utilization;

#[test]
fn a_pool_lent_at_eighty_percent() {
    assert_eq!(
        utilization(2_000_000_000, 8_000_000_000),
        Ok(800_000_000_000_000_000)
    );
}

#[test]
fn an_empty_pool_is_not_utilized() {
    assert_eq!(utilization(0, 0), Ok(0));
}

#[test]
fn a_pool_without_debt_is_not_utilized() {
    assert_eq!(utilization(10_000_000_000, 0), Ok(0));
}

#[test]
fn a_pool_without_cash_is_fully_utilized() {
    assert_eq!(utilization(0, 5), Ok(1_000_000_000_000_000_000));
}

#[test]
fn inexact_divisions_round_up() {
    assert_eq!(utilization(1, 2), Ok(666_666_666_666_666_667));
}

#[test]
fn the_walkthrough_pool_after_180_days() {
    assert_eq!(
        utilization(2_000_000_000, 8_394_520_548),
        Ok(807_590_933_053_201_946)
    );
}

#[test]
fn a_dust_debt_never_rounds_to_zero() {
    assert_eq!(utilization(u64::MAX, 1), Ok(1));
}

#[test]
fn the_pool_total_may_exceed_64_bits() {
    assert_eq!(utilization(u64::MAX, u64::MAX), Ok(500_000_000_000_000_000));
}
