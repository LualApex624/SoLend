//! Expected values are literals computed apart from the application code.

use ex08_health_factor::{health_factor, Asset, Price};
use solend_math::{MathError, WAD};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;

fn asset(mid: u128, confidence: u128, decimals: u8) -> Asset {
    Asset {
        price: Price { mid, confidence },
        decimals,
    }
}

fn sol(dollars: u128) -> Asset {
    asset(dollars * WAD, dollars * WAD / 1_000, 9)
}

fn usdc() -> Asset {
    asset(WAD, WAD / 1_000, 6)
}

#[test]
fn bob_right_after_borrowing() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 8_000 * USDC, &usdc()),
        Ok(Some(1_500_000_000_000_000_000))
    );
}

#[test]
fn bob_after_the_price_fall_is_below_one() {
    assert_eq!(
        health_factor(100 * SOL, &sol(78), 8_000, 6_440_806_274, &usdc()),
        Ok(Some(968_822_804_869_848_814))
    );
}

#[test]
fn collateral_that_exactly_covers_the_debt_gives_one() {
    assert_eq!(
        health_factor(100 * SOL, &sol(100), 8_000, 8_000 * USDC, &usdc()),
        Ok(Some(1_000_000_000_000_000_000))
    );
}

#[test]
fn one_more_unit_of_debt_goes_below_one() {
    assert_eq!(
        health_factor(100 * SOL, &sol(100), 8_000, 8_000 * USDC + 1, &usdc()),
        Ok(Some(999_999_999_875_000_000))
    );
}

#[test]
fn the_confidence_interval_is_ignored() {
    let foggy = asset(150 * WAD, 140 * WAD, 9);
    assert_eq!(
        health_factor(100 * SOL, &foggy, 8_000, 8_000 * USDC, &usdc()),
        Ok(Some(1_500_000_000_000_000_000))
    );
}

#[test]
fn a_position_without_debt_has_no_health_factor() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 0, &usdc()),
        Ok(None)
    );
}

#[test]
fn without_debt_the_debt_price_does_not_matter() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 0, &asset(0, 0, 6)),
        Ok(None)
    );
}

#[test]
fn an_asset_without_threshold_gives_zero() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 0, 8_000 * USDC, &usdc()),
        Ok(Some(0))
    );
}

#[test]
fn the_collateral_value_is_rounded_down() {
    // The collateral is worth 1.5 raw units and the debt exactly 1.
    assert_eq!(
        health_factor(1, &asset(15, 0, 1), 10_000, 1, &asset(1, 0, 0)),
        Ok(Some(1_000_000_000_000_000_000))
    );
}

#[test]
fn the_debt_value_is_rounded_up() {
    // The collateral is worth 10 raw units and the debt 1.5.
    assert_eq!(
        health_factor(1, &asset(10, 0, 0), 10_000, 1, &asset(15, 0, 1)),
        Ok(Some(5_000_000_000_000_000_000))
    );
}

#[test]
fn the_ratio_is_rounded_down() {
    assert_eq!(
        health_factor(2, &asset(1, 0, 0), 10_000, 3, &asset(1, 0, 0)),
        Ok(Some(666_666_666_666_666_666))
    );
}

#[test]
fn a_ratio_too_large_to_store_saturates() {
    assert_eq!(
        health_factor(u64::MAX, &asset(WAD, 0, 0), 10_000, 1, &asset(1, 0, 0)),
        Ok(Some(u128::MAX))
    );
}

#[test]
fn a_debt_without_a_price_is_an_error() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 8_000 * USDC, &asset(0, 0, 6)),
        Err(MathError::DivisionByZero)
    );
}
