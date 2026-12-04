//! Expected values are literals computed apart from the application code.

use ex03_borrow_rate::{borrow_rate, Curve};
use solend_math::MathError;

const WAD: u128 = 1_000_000_000_000_000_000;
const PERCENT: u128 = WAD / 100;

/// base 2%, slope1 10%, slope2 100%, kink 80%
const WALKTHROUGH: Curve = Curve {
    base: 2 * PERCENT,
    slope1: 10 * PERCENT,
    slope2: 100 * PERCENT,
    kink: 80 * PERCENT,
};

/// base 0%, slope1 4%, slope2 75%, kink 45%
const OTHER: Curve = Curve {
    base: 0,
    slope1: 4 * PERCENT,
    slope2: 75 * PERCENT,
    kink: 45 * PERCENT,
};

#[test]
fn an_unused_pool_charges_the_base_rate() {
    assert_eq!(borrow_rate(&WALKTHROUGH, 0), Ok(20_000_000_000_000_000));
}

#[test]
fn below_the_kink_only_the_first_slope_applies() {
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 40 * PERCENT),
        Ok(60_000_000_000_000_000)
    );
}

#[test]
fn the_rate_at_the_kink() {
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 80 * PERCENT),
        Ok(100_000_000_000_000_000)
    );
}

#[test]
fn one_step_above_the_kink_does_not_jump() {
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 80 * PERCENT + 1),
        Ok(100_000_000_000_000_001)
    );
}

#[test]
fn above_the_kink_the_second_slope_applies_to_the_excess() {
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 90 * PERCENT),
        Ok(200_000_000_000_000_000)
    );
    assert_eq!(
        borrow_rate(&WALKTHROUGH, WAD),
        Ok(300_000_000_000_000_000)
    );
}

#[test]
fn the_walkthrough_rates_are_found() {
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 807_590_933_053_201_946),
        Ok(107_590_933_053_201_946)
    );
    assert_eq!(
        borrow_rate(&WALKTHROUGH, 615_181_866_106_403_892),
        Ok(81_518_186_610_640_390)
    );
}

#[test]
fn another_curve_is_followed() {
    assert_eq!(
        borrow_rate(&OTHER, 30 * PERCENT),
        Ok(12_000_000_000_000_000)
    );
    assert_eq!(
        borrow_rate(&OTHER, 45 * PERCENT),
        Ok(18_000_000_000_000_000)
    );
    assert_eq!(
        borrow_rate(&OTHER, 725 * WAD / 1_000),
        Ok(224_250_000_000_000_000)
    );
}

#[test]
fn a_kink_at_zero_leaves_only_the_second_slope() {
    let curve = Curve {
        base: PERCENT,
        slope1: 10 * PERCENT,
        slope2: 50 * PERCENT,
        kink: 0,
    };
    assert_eq!(
        borrow_rate(&curve, 40 * PERCENT),
        Ok(210_000_000_000_000_000)
    );
}

#[test]
fn a_kink_at_full_utilization_leaves_only_the_first_slope() {
    let curve = Curve {
        base: PERCENT,
        slope1: 10 * PERCENT,
        slope2: 50 * PERCENT,
        kink: WAD,
    };
    assert_eq!(borrow_rate(&curve, WAD), Ok(110_000_000_000_000_000));
}

#[test]
fn each_side_of_the_kink_rounds_up() {
    let curve = Curve {
        base: 0,
        slope1: 333_333_333_333_333_333,
        slope2: 1_000_000_000_000_000_001,
        kink: 50 * PERCENT,
    };
    assert_eq!(
        borrow_rate(&curve, 50 * PERCENT + 1),
        Ok(166_666_666_666_666_669)
    );
}

#[test]
fn a_sum_above_128_bits_is_an_error() {
    let curve = Curve {
        base: u128::MAX,
        ..WALKTHROUGH
    };
    assert_eq!(borrow_rate(&curve, WAD / 2), Err(MathError::Overflow));
}

#[test]
fn a_segment_above_128_bits_is_an_error() {
    let curve = Curve {
        base: 0,
        slope1: 0,
        slope2: u128::MAX,
        kink: 0,
    };
    assert_eq!(borrow_rate(&curve, 2 * WAD), Err(MathError::Overflow));
}
