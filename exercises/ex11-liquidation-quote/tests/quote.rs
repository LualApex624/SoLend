//! Expected values are literals computed apart from the application code.

use ex11_liquidation_quote::{quote, LiquidationInput, LiquidationQuote, QuoteError};
use solend_math::{
    health::{Asset, Price},
    MathError, WAD,
};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;
/// Debt of the walkthrough borrower on day 210.
const DEBT: u64 = 6_440_806_274;

fn asset(mid: u128, decimals: u8) -> Asset {
    Asset {
        price: Price { mid, confidence: 0 },
        decimals,
    }
}

fn sol(dollars: u128) -> Asset {
    asset(dollars * WAD, 9)
}

/// 100 SOL against the walkthrough debt, SOL quoted at the given price.
fn walkthrough(sol_price: u128) -> LiquidationInput {
    LiquidationInput {
        debt: DEBT,
        debt_asset: asset(WAD, 6),
        collateral: 100 * SOL,
        collateral_asset: sol(sol_price),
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
    assert_eq!(quote(&input), quoted(780 * USDC, 10_500_000_000, 0));
}

#[test]
fn a_health_factor_of_exactly_one_is_safe() {
    let input = LiquidationInput {
        debt: 8_000 * USDC,
        ..walkthrough(100)
    };
    assert_eq!(quote(&input), Err(QuoteError::PositionHealthy));
}

#[test]
fn the_close_factor_rounds_down() {
    // One unit more than the previous test: half of an odd debt.
    let input = LiquidationInput {
        debt: 8_000 * USDC + 1,
        ..walkthrough(100)
    };
    assert_eq!(quote(&input), quoted(4_000 * USDC, 42 * SOL, 0));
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
fn price_uncertainty_alone_liquidates_nobody() {
    let mut input = LiquidationInput {
        debt: 8_000 * USDC,
        ..walkthrough(100)
    };
    input.collateral_asset.price.confidence = WAD;
    input.debt_asset.price.confidence = WAD / 100;
    assert_eq!(quote(&input), Err(QuoteError::PositionHealthy));
}

#[test]
fn a_health_factor_of_exactly_095_only_opens_half() {
    let input = LiquidationInput {
        debt: 8_000 * USDC,
        ..walkthrough(95)
    };
    assert_eq!(quote(&input), quoted(4_000 * USDC, 44_210_526_315, 0));
}

#[test]
fn just_below_095_the_whole_debt_opens() {
    let input = LiquidationInput {
        debt: 8_000 * USDC + 1,
        ..walkthrough(95)
    };
    assert_eq!(quote(&input), quoted(8_000 * USDC + 1, 88_421_052_642, 0));
}

#[test]
fn a_very_unhealthy_debt_can_be_repaid_in_full() {
    assert_eq!(quote(&walkthrough(75)), quoted(DEBT, 90_171_287_836, 0));
}

#[test]
fn a_debt_of_twice_the_minimum_can_be_repaid_in_full() {
    // Health factor 0.97.
    let input = LiquidationInput {
        debt: 20 * USDC,
        collateral: 242_500_000,
        ..walkthrough(100)
    };
    assert_eq!(quote(&input), quoted(20 * USDC, 210_000_000, 0));
}

#[test]
fn just_above_twice_the_minimum_only_half_opens() {
    let input = LiquidationInput {
        debt: 20 * USDC + 2,
        collateral: 242_500_025,
        ..walkthrough(100)
    };
    assert_eq!(quote(&input), quoted(10 * USDC + 1, 105_000_010, 0));
}

#[test]
fn a_huge_minimum_makes_every_debt_small() {
    let input = LiquidationInput {
        debt: 8_000 * USDC,
        min_borrow: u64::MAX,
        ..walkthrough(99)
    };
    assert_eq!(quote(&input), quoted(8_000 * USDC, 84_848_484_848, 0));
}

#[test]
fn when_collateral_runs_out_the_rest_is_bad_debt() {
    assert_eq!(
        quote(&walkthrough(50)),
        quoted(4_761_904_762, 100 * SOL, 1_678_901_512)
    );
}

#[test]
fn collateral_worth_less_than_the_bonus_requires_is_not_enough() {
    // The collateral is still worth more than the debt, but not debt plus 5%.
    assert_eq!(
        quote(&walkthrough(66)),
        quoted(6_285_714_286, 100 * SOL, 155_091_988)
    );
}

#[test]
fn a_capped_liquidator_leaves_the_rest_of_an_insolvent_position() {
    let input = LiquidationInput {
        max_repay: 1_000 * USDC,
        ..walkthrough(50)
    };
    assert_eq!(quote(&input), quoted(1_000 * USDC, 21 * SOL, 0));
}

#[test]
fn seizing_exactly_all_the_collateral_realizes_the_loss() {
    let input = LiquidationInput {
        debt: 1_000 * USDC,
        collateral: 10_500_000_000,
        max_repay: 780 * USDC,
        ..walkthrough(78)
    };
    assert_eq!(
        quote(&input),
        quoted(780 * USDC, 10_500_000_000, 220 * USDC)
    );
}

#[test]
fn a_partial_repayment_cannot_leave_dust() {
    let input = LiquidationInput {
        max_repay: DEBT - 10 * USDC + 1,
        ..walkthrough(75)
    };
    assert_eq!(quote(&input), Err(QuoteError::DustDebtRemaining));
}

#[test]
fn the_remaining_debt_may_equal_the_minimum() {
    let input = LiquidationInput {
        max_repay: DEBT - 10 * USDC,
        ..walkthrough(75)
    };
    assert_eq!(quote(&input), quoted(6_430_806_274, 90_031_287_836, 0));
}

#[test]
fn a_tiny_loss_with_no_collateral_left_is_bad_debt_not_dust() {
    let input = LiquidationInput {
        collateral_asset: asset(676 * WAD / 10, 9),
        ..walkthrough(0)
    };
    assert_eq!(quote(&input), quoted(6_438_095_239, 100 * SOL, 2_711_035));
}

#[test]
fn offering_nothing_liquidates_nothing() {
    let input = LiquidationInput {
        max_repay: 0,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), Err(QuoteError::NothingToLiquidate));
}

#[test]
fn a_repayment_too_small_to_seize_anything_is_refused() {
    let input = LiquidationInput {
        debt: 6_440 * USDC,
        collateral: 1_000,
        collateral_asset: asset(100_000 * WAD, 8),
        max_repay: 1,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), Err(QuoteError::NothingToLiquidate));
}

#[test]
fn a_position_without_collateral_offers_nothing() {
    let input = LiquidationInput {
        collateral: 0,
        ..walkthrough(78)
    };
    assert_eq!(quote(&input), Err(QuoteError::NothingToLiquidate));
}

#[test]
fn a_seizure_beyond_128_bits_takes_all_the_collateral() {
    // The collateral token is worth almost nothing and has twelve decimals.
    let input = LiquidationInput {
        debt: 1_000_000_000_000_000,
        collateral: u64::MAX,
        collateral_asset: asset(1, 12),
        ..walkthrough(0)
    };
    assert_eq!(quote(&input), quoted(1, u64::MAX, 999_999_999_999_999));
}

#[test]
fn a_collateral_without_a_price_is_an_error() {
    assert_eq!(
        quote(&walkthrough(0)),
        Err(QuoteError::Math(MathError::DivisionByZero))
    );
}
