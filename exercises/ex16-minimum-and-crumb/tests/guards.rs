//! Expected values are literals computed apart from the application code.

use ex16_minimum_and_crumb::{
    applicable_minimum, check_repayment, debt_bought_by, repayable, settle, Liquidation, Refusal,
    Terms, FULL_LIQUIDATION_HEALTH,
};
use solend_math::{
    health::{Asset, Price},
    WAD,
};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;
const MIN: u64 = 10 * USDC;
/// Debt of the walkthrough borrower on day 210.
const DEBT: u64 = 6_440_806_274;
/// A health factor that is only slightly unhealthy.
const SLIGHTLY_UNHEALTHY: u128 = WAD / 100 * 97;

fn asset(dollars: u128, decimals: u8) -> Asset {
    Asset {
        price: Price {
            mid: dollars * WAD,
            confidence: 0,
        },
        decimals,
    }
}

/// SOL collateral against a USDC debt, 5% bonus.
fn terms(sol_price: u128) -> Terms {
    Terms {
        collateral_asset: asset(sol_price, 9),
        debt_asset: asset(1, 6),
        bonus_bps: 500,
    }
}

/// The walkthrough debt against 100 SOL.
fn liquidation(sol_price: u128, repay: u64, seize: u64) -> Liquidation {
    Liquidation {
        debt: DEBT,
        repay,
        collateral: 100 * SOL,
        seize,
        min_borrow: MIN,
        terms: terms(sol_price),
    }
}

#[test]
fn the_pool_minimum_binds_a_debt_above_it() {
    assert_eq!(applicable_minimum(DEBT, MIN), MIN);
}

#[test]
fn the_pool_minimum_binds_a_debt_equal_to_it() {
    assert_eq!(applicable_minimum(MIN, MIN), MIN);
}

#[test]
fn a_debt_under_the_pool_minimum_is_bound_by_nothing() {
    assert_eq!(applicable_minimum(MIN - 1, MIN), 0);
    assert_eq!(applicable_minimum(DEBT, u64::MAX), 0);
}

#[test]
fn a_repayment_may_leave_a_large_debt_or_none() {
    assert_eq!(check_repayment(8_000 * USDC, 7_000 * USDC, MIN), Ok(()));
    assert_eq!(check_repayment(8_000 * USDC, 0, MIN), Ok(()));
}

#[test]
fn a_repayment_may_leave_exactly_the_minimum() {
    assert_eq!(check_repayment(8_000 * USDC, MIN, MIN), Ok(()));
}

#[test]
fn a_repayment_cannot_push_a_debt_under_the_minimum() {
    assert_eq!(
        check_repayment(8_000 * USDC, MIN - 1, MIN),
        Err(Refusal::DustDebtRemaining)
    );
    assert_eq!(
        check_repayment(MIN, MIN - 1, MIN),
        Err(Refusal::DustDebtRemaining)
    );
}

#[test]
fn a_debt_already_under_the_minimum_is_free_to_shrink() {
    assert_eq!(
        check_repayment(8_000 * USDC, 7_000 * USDC, u64::MAX),
        Ok(())
    );
    assert_eq!(check_repayment(MIN - 1, 1, MIN), Ok(()));
}

#[test]
fn half_of_a_slightly_unhealthy_debt_may_be_repaid() {
    assert_eq!(repayable(DEBT, SLIGHTLY_UNHEALTHY, MIN), Ok(3_220_403_137));
}

#[test]
fn the_half_is_rounded_down() {
    assert_eq!(
        repayable(8_000 * USDC + 1, SLIGHTLY_UNHEALTHY, MIN),
        Ok(4_000 * USDC)
    );
}

#[test]
fn the_whole_debt_opens_only_strictly_below_a_health_of_0_95() {
    assert_eq!(
        repayable(8_000 * USDC, FULL_LIQUIDATION_HEALTH, MIN),
        Ok(4_000 * USDC)
    );
    assert_eq!(
        repayable(8_000 * USDC, FULL_LIQUIDATION_HEALTH - 1, MIN),
        Ok(8_000 * USDC)
    );
}

#[test]
fn a_debt_of_at_most_twice_the_minimum_may_be_repaid_in_full() {
    assert_eq!(repayable(2 * MIN, SLIGHTLY_UNHEALTHY, MIN), Ok(2 * MIN));
    assert_eq!(repayable(2 * MIN + 1, SLIGHTLY_UNHEALTHY, MIN), Ok(MIN));
}

#[test]
fn a_raised_minimum_leaves_the_close_factor_in_place() {
    assert_eq!(
        repayable(DEBT, SLIGHTLY_UNHEALTHY, u64::MAX),
        Ok(3_220_403_137)
    );
}

#[test]
fn doubling_a_huge_minimum_does_not_overflow() {
    assert_eq!(
        repayable(u64::MAX, SLIGHTLY_UNHEALTHY, u64::MAX),
        Ok(u64::MAX)
    );
}

#[test]
fn the_bonus_is_deducted_from_what_collateral_buys() {
    // 100 SOL at 50 dollars are 5 000 dollars, or 4 761.904762 once 5% is deducted.
    assert_eq!(debt_bought_by(100 * SOL, &terms(50)), Ok(4_761_904_762));
}

#[test]
fn the_debt_price_divides_what_collateral_buys() {
    let dearer = Terms {
        debt_asset: asset(2, 6),
        ..terms(50)
    };
    assert_eq!(debt_bought_by(100 * SOL, &dearer), Ok(2_380_952_381));
}

#[test]
fn what_collateral_buys_is_rounded_up() {
    assert_eq!(debt_bought_by(209_999_998, &terms(50)), Ok(10 * USDC));
    assert_eq!(debt_bought_by(19, &terms(50)), Ok(1));
    assert_eq!(debt_bought_by(0, &terms(50)), Ok(0));
}

#[test]
fn a_purchase_too_large_for_a_u64_is_capped() {
    let precious = Terms {
        collateral_asset: asset(100_000, 8),
        ..terms(50)
    };
    assert_eq!(debt_bought_by(u64::MAX, &precious), Ok(u64::MAX));
}

#[test]
fn a_partial_liquidation_that_leaves_enough_on_both_sides_is_accepted() {
    let call = liquidation(78, 3_220_403_137, 43_351_580_690);
    assert_eq!(settle(&call), Ok(0));
}

#[test]
fn seizing_everything_writes_the_rest_off() {
    let call = liquidation(50, 4_761_904_762, 100 * SOL);
    assert_eq!(settle(&call), Ok(1_678_901_512));
}

#[test]
fn seizing_everything_writes_off_even_a_tiny_rest() {
    let call = liquidation(75, DEBT - 1, 100 * SOL);
    assert_eq!(settle(&call), Ok(1));
}

#[test]
fn a_crumb_of_collateral_cannot_keep_bad_debt_alive() {
    // 19 lamports would stay under 1 678.901513 USDC of debt.
    let call = liquidation(50, 4_761_904_761, 99_999_999_981);
    assert_eq!(settle(&call), Err(Refusal::DustCollateralRemaining));
}

#[test]
fn the_collateral_left_may_buy_exactly_the_minimum() {
    let call = liquidation(50, 4_751_904_762, 99_790_000_002);
    assert_eq!(settle(&call), Ok(0));
}

#[test]
fn the_collateral_left_cannot_buy_less_than_the_minimum() {
    let call = liquidation(50, 4_751_904_763, 99_790_000_023);
    assert_eq!(settle(&call), Err(Refusal::DustCollateralRemaining));
}

#[test]
fn a_partial_liquidation_cannot_leave_a_dust_debt() {
    let call = liquidation(75, DEBT - 1, 90_171_287_822);
    assert_eq!(settle(&call), Err(Refusal::DustDebtRemaining));
}

#[test]
fn a_partial_liquidation_may_leave_exactly_the_minimum_debt() {
    let call = liquidation(75, DEBT - MIN, 90_031_287_836);
    assert_eq!(settle(&call), Ok(0));
}

#[test]
fn the_debt_left_is_judged_before_the_collateral_left() {
    // With 90.2 SOL locked, both what is owed and what is left end up too small.
    let call = Liquidation {
        collateral: 90_200_000_000,
        ..liquidation(75, DEBT - 1, 90_171_287_822)
    };
    assert_eq!(settle(&call), Err(Refusal::DustDebtRemaining));
}

#[test]
fn a_debt_fully_repaid_may_leave_any_collateral() {
    let call = Liquidation {
        collateral: 90_171_287_837,
        ..liquidation(75, DEBT, 90_171_287_836)
    };
    assert_eq!(settle(&call), Ok(0));
}

#[test]
fn a_debt_under_a_raised_minimum_may_still_end_over_a_crumb() {
    // A limit the project accepts: nothing binds this debt any more.
    let call = Liquidation {
        min_borrow: u64::MAX,
        ..liquidation(50, 4_761_904_761, 99_999_999_981)
    };
    assert_eq!(settle(&call), Ok(0));
}
