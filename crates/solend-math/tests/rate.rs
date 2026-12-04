use solend_math::{
    rate::{supply_rate, utilization, RateCurve},
    WAD,
};

/// base 2%, slope1 10%, slope2 100%, kink 80%
fn curve() -> RateCurve {
    RateCurve::from_bps(200, 1_000, 10_000, 8_000)
}

const PERCENT: u128 = WAD / 100;

#[test]
fn utilization_is_borrows_over_cash_plus_borrows() {
    assert_eq!(utilization(2_000_000_000, 8_000_000_000), Ok(80 * PERCENT));
}

#[test]
fn utilization_of_an_empty_pool_is_zero() {
    assert_eq!(utilization(0, 0), Ok(0));
}

#[test]
fn utilization_is_full_when_no_cash_remains() {
    assert_eq!(utilization(0, 5), Ok(WAD));
}

#[test]
fn utilization_rounds_up() {
    assert_eq!(utilization(1, 2), Ok(666_666_666_666_666_667));
}

#[test]
fn borrow_rate_at_zero_utilization_is_the_base_rate() {
    assert_eq!(curve().borrow_rate(0), Ok(2 * PERCENT));
}

#[test]
fn borrow_rate_below_the_kink_follows_slope_one() {
    assert_eq!(curve().borrow_rate(40 * PERCENT), Ok(6 * PERCENT));
}

#[test]
fn borrow_rate_at_the_kink_is_continuous() {
    assert_eq!(curve().borrow_rate(80 * PERCENT), Ok(10 * PERCENT));
}

#[test]
fn borrow_rate_above_the_kink_follows_slope_two() {
    assert_eq!(curve().borrow_rate(90 * PERCENT), Ok(20 * PERCENT));
    assert_eq!(curve().borrow_rate(WAD), Ok(30 * PERCENT));
}

#[test]
fn supply_rate_shares_borrow_interest_after_reserves() {
    // 10% x 80% x (1 - 10%) = 7.2%
    assert_eq!(
        supply_rate(10 * PERCENT, 80 * PERCENT, 1_000),
        Ok(72 * PERCENT / 10)
    );
}

#[test]
fn both_slopes_round_the_borrow_rate_up() {
    assert_eq!(curve().borrow_rate(1), Ok(2 * PERCENT + 1));
    let gentle = RateCurve::from_bps(200, 1_000, 1_000, 8_000);
    assert_eq!(gentle.borrow_rate(80 * PERCENT + 1), Ok(10 * PERCENT + 1));
}

#[test]
fn the_supply_rate_rounds_down_at_each_step() {
    assert_eq!(supply_rate(3, WAD / 2, 0), Ok(1));
    assert_eq!(supply_rate(3, WAD, 1_000), Ok(2));
}
