use solend_math::{
    health::{Asset, Price},
    liquidation::{quote, LiquidationInput, LiquidationQuote, QuoteError},
};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;
/// Debt of the walkthrough borrower on day 210.
const DEBT: u64 = 6_440_806_274;

fn asset(dollars: u64, decimals: u8) -> Asset {
    Asset {
        price: Price::from_oracle(dollars * 100_000_000, dollars * 100_000, -8).unwrap(),
        decimals,
    }
}

/// 100 SOL against the walkthrough debt, SOL quoted at the given price.
fn walkthrough(sol_price: u64) -> LiquidationInput {
    LiquidationInput {
        debt: DEBT,
        debt_asset: asset(1, 6),
        collateral: 100 * SOL,
        collateral_asset: asset(sol_price, 9),
        threshold_bps: 8_000,
        bonus_bps: 500,
        min_borrow: 10 * USDC,
        max_repay: u64::MAX,
    }
}

fn quoted(repay: u64, seize: u64, bad_debt: u64) -> Result<LiquidationQuote, QuoteError> {
    Ok(LiquidationQuote {
        repay,
        seize,
        bad_debt,
    })
}

#[test]
fn half_of_a_slightly_unhealthy_debt_can_be_repaid() {
    assert_eq!(
        quote(&walkthrough(78)),
        quoted(3_220_403_137, 43_351_580_690, 0)
    );
}

#[test]
fn the_liquidator_may_repay_less_than_allowed() {
    let input = LiquidationInput {
        max_repay: 780 * USDC,
        ..walkthrough(78)
    };
    // 780 dollars plus 5% is 10.5 SOL at 78 dollars.
    assert_eq!(quote(&input), quoted(780 * USDC, 10_500_000_000, 0));
}

#[test]
fn a_health_factor_of_exactly_one_is_safe() {
    let at_one = LiquidationInput {
        debt: 8_000 * USDC,
        ..walkthrough(100)
    };
    assert_eq!(quote(&at_one), Err(QuoteError::PositionHealthy));
    let just_below = LiquidationInput {
        debt: 8_000 * USDC + 1,
        ..at_one
    };
    assert!(quote(&just_below).is_ok());
}

#[test]
fn a_position_without_debt_is_healthy() {
    let input = LiquidationInput {
        debt: 0,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), Err(QuoteError::PositionHealthy));
}

#[test]
fn the_whole_debt_can_be_repaid_below_a_health_of_0_95() {
    assert_eq!(quote(&walkthrough(75)), quoted(DEBT, 90_171_287_836, 0));
}

#[test]
fn a_small_debt_can_be_repaid_in_full() {
    // Health factor 0.97 on a debt of twice the minimum.
    let small = LiquidationInput {
        debt: 20 * USDC,
        collateral: 242_500_000,
        ..walkthrough(100)
    };
    assert_eq!(quote(&small).map(|q| q.repay), Ok(20 * USDC));
    let larger = LiquidationInput {
        debt: 20 * USDC + 2,
        collateral: 242_500_025,
        ..small
    };
    assert_eq!(quote(&larger).map(|q| q.repay), Ok(10 * USDC + 1));
}

#[test]
fn when_collateral_runs_out_the_rest_is_bad_debt() {
    assert_eq!(
        quote(&walkthrough(50)),
        quoted(4_761_904_762, 100 * SOL, 1_678_901_512)
    );
}

#[test]
fn a_partial_repayment_cannot_leave_dust() {
    let input = LiquidationInput {
        max_repay: DEBT - 1,
        ..walkthrough(75)
    };
    assert_eq!(quote(&input), Err(QuoteError::DustDebtRemaining));
}

#[test]
fn a_repayment_too_small_to_seize_anything_is_refused() {
    let expensive = LiquidationInput {
        collateral: 1_000,
        collateral_asset: asset(100_000, 8),
        debt: 6_440 * USDC,
        max_repay: 1,
        ..walkthrough(78)
    };
    assert_eq!(quote(&expensive), Err(QuoteError::NothingToLiquidate));
    let nothing = LiquidationInput {
        max_repay: 0,
        ..walkthrough(78)
    };
    assert_eq!(quote(&nothing), Err(QuoteError::NothingToLiquidate));
}

#[test]
fn bad_debt_cannot_be_kept_alive_by_a_crumb_of_collateral() {
    // One unit less than what buys everything would leave lamports and 1 678 USDC of debt.
    let input = LiquidationInput {
        max_repay: 4_761_904_761,
        ..walkthrough(50)
    };
    assert_eq!(quote(&input), Err(QuoteError::DustCollateralRemaining));
}

#[test]
fn the_collateral_left_under_bad_debt_must_still_buy_the_minimum() {
    // At 50 dollars a SOL, 210 000 019 lamports buy back 10.000001 USDC of debt.
    let enough = LiquidationInput {
        max_repay: 4_751_904_761,
        ..walkthrough(50)
    };
    assert_eq!(quote(&enough), quoted(4_751_904_761, 99_789_999_981, 0));
    let too_little = LiquidationInput {
        max_repay: 4_751_904_763,
        ..walkthrough(50)
    };
    assert_eq!(quote(&too_little), Err(QuoteError::DustCollateralRemaining));
}

#[test]
fn a_raised_minimum_does_not_open_a_debt_to_full_liquidation() {
    let input = LiquidationInput {
        min_borrow: u64::MAX,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), quoted(3_220_403_137, 43_351_580_690, 0));
}

#[test]
fn a_debt_below_a_raised_minimum_can_still_be_partly_liquidated() {
    let input = LiquidationInput {
        min_borrow: u64::MAX,
        max_repay: 780 * USDC,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), quoted(780 * USDC, 10_500_000_000, 0));
}

#[test]
fn the_close_factor_still_applies_at_a_health_of_exactly_0_95() {
    // 100 SOL at 95 dollars, 80% of it, over 8 000 dollars is exactly 0.95.
    let at = LiquidationInput {
        debt: 8_000 * USDC,
        ..walkthrough(95)
    };
    assert_eq!(quote(&at).map(|q| q.repay), Ok(4_000 * USDC));
    let below = LiquidationInput {
        debt: 8_000 * USDC + 1,
        ..at
    };
    assert_eq!(quote(&below).map(|q| q.repay), Ok(8_000 * USDC + 1));
}

#[test]
fn the_close_factor_rounds_down() {
    let input = LiquidationInput {
        debt: 8_000 * USDC + 1,
        ..walkthrough(99)
    };
    assert_eq!(quote(&input).map(|q| q.repay), Ok(4_000 * USDC));
}

#[test]
fn a_partial_repayment_may_leave_exactly_the_minimum() {
    let input = LiquidationInput {
        max_repay: DEBT - 10 * USDC,
        ..walkthrough(75)
    };
    assert_eq!(quote(&input).map(|q| q.repay), Ok(DEBT - 10 * USDC));
}

#[test]
fn a_debt_of_exactly_the_minimum_is_a_small_debt() {
    // Slightly unhealthy: only the minimum, reached exactly, can open the whole debt.
    let input = LiquidationInput {
        min_borrow: DEBT,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input).map(|q| q.repay), Ok(DEBT));
}

/// 205 USDC against 2.0475 SOL at 100 dollars, with a minimum of 100 USDC.
fn near_the_minimum(max_repay: u64) -> LiquidationInput {
    LiquidationInput {
        debt: 205 * USDC,
        collateral: 2_047_500_000,
        threshold_bps: 9_500,
        min_borrow: 100 * USDC,
        max_repay,
        ..walkthrough(100)
    }
}

#[test]
fn the_collateral_left_may_buy_exactly_the_minimum() {
    // 1.05 SOL stay behind: 105 dollars, which buy 100 USDC of debt after the bonus.
    assert_eq!(
        quote(&near_the_minimum(95 * USDC)),
        quoted(95 * USDC, 997_500_000, 0)
    );
    assert_eq!(
        quote(&near_the_minimum(95 * USDC + 2)),
        Err(QuoteError::DustCollateralRemaining)
    );
}

#[test]
fn under_the_close_factor_the_largest_offer_can_leave_a_crumb() {
    // 2.055 SOL: half of the debt may be repaid, but that much leaves too little.
    let input = LiquidationInput {
        collateral: 2_055_000_000,
        ..near_the_minimum(u64::MAX)
    };
    assert_eq!(quote(&input), Err(QuoteError::DustCollateralRemaining));
    // The exact ceiling, which the web app finds by bisection.
    let offering = |max_repay| quote(&LiquidationInput { max_repay, ..input });
    assert!(offering(95_714_286).is_ok());
    assert_eq!(
        offering(95_714_287),
        Err(QuoteError::DustCollateralRemaining)
    );
}
