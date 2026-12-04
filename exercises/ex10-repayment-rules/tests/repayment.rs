//! Expected values are literals computed apart from the application code.

use ex10_repayment_rules::{repay, Loan, RepayError};
use solend_math::{debt::debt_amount, MathError, WAD};

const USDC: u64 = 1_000_000;
const MIN: u64 = 10 * USDC;
/// Borrow index of the walkthrough after 180 days.
const INDEX: u128 = 1_049_315_068_493_150_685;
/// Debt of 8 000 USDC borrowed at index one, read at `INDEX`.
const OWED: u64 = 8_394_520_548;
const BOB: u128 = 8_000_000_000 * WAD;
const OTHERS: u128 = 500_000_000 * WAD;

fn walkthrough() -> Loan {
    Loan {
        scaled_debt: BOB,
        total_scaled_debt: BOB + OTHERS,
        cash: 2_000 * USDC,
    }
}

/// A debt of 100 USDC while the index is still one.
fn small() -> Loan {
    let scaled = 100_000_000 * WAD;
    Loan {
        scaled_debt: scaled,
        total_scaled_debt: scaled,
        cash: 0,
    }
}

/// Asserts that the call fails and changes nothing.
fn refused(mut loan: Loan, offered: u64, index: u128, expected: RepayError) {
    let before = loan;
    assert_eq!(repay(&mut loan, offered, index, MIN), Err(expected));
    assert_eq!(loan, before);
}

#[test]
fn a_partial_repayment_takes_what_is_offered() {
    let mut loan = walkthrough();
    assert_eq!(repay(&mut loan, 2_000 * USDC, INDEX, MIN), Ok(2_000 * USDC));
    assert_eq!(loan.cash, 4_000 * USDC);
    assert_eq!(debt_amount(loan.scaled_debt, INDEX), Ok(6_394_520_548));
}

#[test]
fn a_partial_repayment_clears_scaled_debt_rounded_down() {
    let mut loan = walkthrough();
    repay(&mut loan, 2_000 * USDC, INDEX, MIN).unwrap();
    assert_eq!(loan.scaled_debt, 6_093_994_778_067_885_117_617_885_459);
}

#[test]
fn the_pool_total_drops_by_the_same_amount() {
    let mut loan = walkthrough();
    repay(&mut loan, 2_000 * USDC, INDEX, MIN).unwrap();
    assert_eq!(loan.total_scaled_debt - loan.scaled_debt, OTHERS);
}

#[test]
fn offering_everything_takes_only_the_debt() {
    let mut loan = walkthrough();
    assert_eq!(repay(&mut loan, u64::MAX, INDEX, MIN), Ok(OWED));
    assert_eq!(
        loan,
        Loan {
            scaled_debt: 0,
            total_scaled_debt: OTHERS,
            cash: 2_000 * USDC + OWED,
        }
    );
}

#[test]
fn offering_exactly_the_debt_clears_it() {
    let mut loan = walkthrough();
    assert_eq!(repay(&mut loan, OWED, INDEX, MIN), Ok(OWED));
    assert_eq!(loan.scaled_debt, 0);
}

#[test]
fn the_remaining_debt_may_equal_the_minimum() {
    let mut loan = small();
    assert_eq!(repay(&mut loan, 90 * USDC, WAD, MIN), Ok(90 * USDC));
    assert_eq!(loan.scaled_debt, 10_000_000 * WAD);
}

#[test]
fn a_remaining_debt_below_the_minimum_is_refused() {
    refused(small(), 90 * USDC + 1, WAD, RepayError::DustDebtRemaining);
}

#[test]
fn the_minimum_is_judged_on_the_debt_with_interest() {
    let mut loan = walkthrough();
    assert_eq!(
        repay(&mut loan, 8_384_520_548, INDEX, MIN),
        Ok(8_384_520_548)
    );
    refused(
        walkthrough(),
        8_384_520_549,
        INDEX,
        RepayError::DustDebtRemaining,
    );
}

#[test]
fn one_unit_short_of_the_debt_is_dust() {
    refused(
        walkthrough(),
        OWED - 1,
        INDEX,
        RepayError::DustDebtRemaining,
    );
}

#[test]
fn without_a_minimum_one_unit_may_remain() {
    let mut loan = walkthrough();
    assert_eq!(repay(&mut loan, OWED - 1, INDEX, 0), Ok(OWED - 1));
    assert_eq!(debt_amount(loan.scaled_debt, INDEX), Ok(1));
}

#[test]
fn a_debt_already_below_the_minimum_can_be_cleared() {
    // The minimum was raised after this loan was taken.
    let mut loan = small();
    assert_eq!(
        repay(&mut loan, u64::MAX, WAD, 1_000 * USDC),
        Ok(100 * USDC)
    );
    assert_eq!(loan.scaled_debt, 0);
}

#[test]
fn an_empty_repayment_is_refused() {
    refused(walkthrough(), 0, INDEX, RepayError::ZeroAmount);
}

#[test]
fn the_empty_amount_is_reported_before_the_missing_debt() {
    let nothing = Loan {
        scaled_debt: 0,
        total_scaled_debt: OTHERS,
        cash: 0,
    };
    refused(nothing, 0, INDEX, RepayError::ZeroAmount);
}

#[test]
fn there_must_be_a_debt_to_repay() {
    let nothing = Loan {
        scaled_debt: 0,
        total_scaled_debt: OTHERS,
        cash: 0,
    };
    refused(nothing, 1, INDEX, RepayError::NoDebt);
}

#[test]
fn a_pool_total_smaller_than_the_position_is_an_error() {
    let broken = Loan {
        total_scaled_debt: BOB - 1,
        ..walkthrough()
    };
    refused(
        broken,
        u64::MAX,
        INDEX,
        RepayError::Math(MathError::Overflow),
    );
}

#[test]
fn a_cash_overflow_changes_nothing() {
    let full = Loan {
        cash: u64::MAX,
        ..walkthrough()
    };
    refused(
        full,
        1_000 * USDC,
        INDEX,
        RepayError::Math(MathError::Overflow),
    );
}
