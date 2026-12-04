//! Expected values are literals computed apart from the application code.

use ex04_interest_index::next_borrow_index;
use solend_math::MathError;

const WAD: u128 = 1_000_000_000_000_000_000;
const PERCENT: u128 = WAD / 100;
const DAY: u64 = 86_400;
const YEAR: u64 = 31_536_000;

#[test]
fn no_time_leaves_the_index_unchanged() {
    assert_eq!(
        next_borrow_index(1_049_315_068_493_150_685, 10 * PERCENT, 0),
        Ok(1_049_315_068_493_150_685)
    );
}

#[test]
fn a_zero_rate_leaves_the_index_unchanged() {
    assert_eq!(next_borrow_index(WAD, 0, DAY), Ok(WAD));
}

#[test]
fn half_a_year_at_ten_percent() {
    assert_eq!(
        next_borrow_index(WAD, 10 * PERCENT, 180 * DAY),
        Ok(1_049_315_068_493_150_685)
    );
}

#[test]
fn one_year_at_twenty_percent() {
    assert_eq!(
        next_borrow_index(WAD, 20 * PERCENT, YEAR),
        Ok(1_200_000_000_000_000_000)
    );
}

#[test]
fn the_smallest_interest_still_counts() {
    assert_eq!(next_borrow_index(WAD, 1, 1), Ok(1_000_000_000_000_000_001));
}

#[test]
fn rounding_happens_once_at_the_end() {
    assert_eq!(
        next_borrow_index(3 * WAD, 1, 1),
        Ok(3_000_000_000_000_000_001)
    );
}

#[test]
fn the_walkthrough_continues_to_day_210() {
    assert_eq!(
        next_borrow_index(1_049_315_068_493_150_685, 88_066_491_688_725_189, 30 * DAY),
        Ok(1_056_910_369_596_573_109)
    );
}

#[test]
fn monthly_updates_compound() {
    let mut index = WAD;
    for _ in 0..12 {
        index = next_borrow_index(index, 12 * PERCENT, YEAR / 12).unwrap();
    }
    // A single yearly update would stop at 1.12.
    assert_eq!(index, 1_126_825_030_131_969_723);
}

#[test]
fn an_index_above_128_bits_is_an_error() {
    assert_eq!(
        next_borrow_index(u128::MAX - 1, WAD, YEAR),
        Err(MathError::Overflow)
    );
}

#[test]
fn an_absurd_rate_is_an_error_not_a_panic() {
    assert_eq!(
        next_borrow_index(WAD, u128::MAX, u64::MAX),
        Err(MathError::Overflow)
    );
}
