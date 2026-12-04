use solend_math::{
    debt::{debt_amount, repayment, scaled_debt},
    interest::{accrue, Accrual},
    MathError, WAD,
};

const PERCENT: u128 = WAD / 100;
const DAY: u64 = 86_400;
const USDC: u64 = 1_000_000;

#[test]
fn borrowing_at_index_one_records_the_exact_amount() {
    let scaled = scaled_debt(8_000 * USDC, WAD).unwrap();
    assert_eq!(scaled, 8_000_000_000 * WAD);
    assert_eq!(debt_amount(scaled, WAD), Ok(8_000 * USDC));
}

#[test]
fn recorded_debt_is_never_below_the_borrowed_amount() {
    let index = 1_049_315_068_493_150_685;
    let scaled = scaled_debt(100, index).unwrap();
    // Rounding up twice may cost the borrower one base unit.
    assert_eq!(debt_amount(scaled, index), Ok(101));
}

#[test]
fn half_a_year_at_ten_percent_matches_the_walkthrough() {
    let scaled = scaled_debt(8_000 * USDC, WAD).unwrap();
    let after = accrue(WAD, scaled, 0, 10 * PERCENT, 1_000, 180 * DAY).unwrap();
    assert_eq!(
        after,
        Accrual {
            borrow_index: 1_049_315_068_493_150_685,
            reserves_wad: 39_452_054_794_520_548 * 1_000_000_000,
        }
    );
    assert_eq!(debt_amount(scaled, after.borrow_index), Ok(8_394_520_548));
}

#[test]
fn no_time_means_no_interest() {
    let after = accrue(WAD, 5 * WAD, 7, 10 * PERCENT, 1_000, 0).unwrap();
    assert_eq!(
        after,
        Accrual {
            borrow_index: WAD,
            reserves_wad: 7
        }
    );
}

#[test]
fn one_second_of_interest_still_moves_the_index_up() {
    let after = accrue(WAD, 0, 0, 1, 0, 1).unwrap();
    assert_eq!(after.borrow_index, WAD + 1);
}

#[test]
fn splitting_a_period_never_lowers_the_index() {
    let rate = 20 * PERCENT;
    let once = accrue(WAD, 0, 0, rate, 0, 365 * DAY).unwrap();
    let mut index = WAD;
    for _ in 0..365 {
        index = accrue(index, 0, 0, rate, 0, DAY).unwrap().borrow_index;
    }
    assert_eq!(once.borrow_index, 120 * PERCENT);
    assert!(index > once.borrow_index);
    // Daily compounding of 20% stays under continuous compounding (22.14%).
    assert!(index < 12_215 * WAD / 10_000);
}

#[test]
fn index_overflow_is_an_error() {
    assert_eq!(
        accrue(u128::MAX - 1, 0, 0, WAD, 0, 365 * DAY),
        Err(MathError::Overflow)
    );
}

#[test]
fn partial_repayment_matches_the_walkthrough() {
    let index = 1_049_315_068_493_150_685;
    let scaled = scaled_debt(8_000 * USDC, WAD).unwrap();
    let paid = repayment(scaled, 2_000 * USDC, index).unwrap();
    assert_eq!(paid.amount, 2_000 * USDC);
    assert_eq!(
        debt_amount(scaled - paid.scaled_reduction, index),
        Ok(6_394_520_548)
    );
}

#[test]
fn overpaying_only_takes_the_debt_and_clears_it() {
    let index = 1_049_315_068_493_150_685;
    let scaled = scaled_debt(8_000 * USDC, WAD).unwrap();
    let paid = repayment(scaled, u64::MAX, index).unwrap();
    assert_eq!(paid.amount, 8_394_520_548);
    assert_eq!(paid.scaled_reduction, scaled);
}

#[test]
fn growth_applies_to_the_current_index() {
    let after = accrue(120 * PERCENT, 0, 0, 10 * PERCENT, 0, 365 * DAY).unwrap();
    assert_eq!(after.borrow_index, 132 * PERCENT);
}

#[test]
fn interest_and_the_reserve_share_round_up() {
    let year = 365 * DAY;
    let all_to_reserves = accrue(WAD, 1, 0, 10 * PERCENT, 10_000, year).unwrap();
    assert_eq!(all_to_reserves.reserves_wad, 1);
    let a_tenth = accrue(WAD, 10, 0, 10 * PERCENT, 1_000, year).unwrap();
    assert_eq!(a_tenth.reserves_wad, 1);
}

#[test]
fn a_partial_repayment_clears_debt_rounded_down() {
    let index = 1_049_315_068_493_150_685;
    let scaled = scaled_debt(8_000 * USDC, WAD).unwrap();
    let paid = repayment(scaled, 2_000 * USDC, index).unwrap();
    assert_eq!(paid.scaled_reduction, 1_906_005_221_932_114_882_382_114_541);
}
