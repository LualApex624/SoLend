//! Liquidating the walkthrough borrower: 100 SOL against 8 000 USDC.

#![allow(clippy::result_large_err)]

mod common;

use common::{
    assert_error,
    borrower::{walkthrough, Borrower, Walkthrough},
    liquidator::Liquidator,
    oracle::{dollars, Quote},
    protocol::{SOL, USDC},
};
use litesvm::types::TransactionResult;
use solend::state::PAUSE_ALL;

const DEBT: u64 = 8_000 * USDC;

/// A borrower, a funded liquidator, and SOL moved to a new price.
fn after_fall(sol_price: u64) -> (Walkthrough, Borrower, Liquidator) {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let liquidator = market
        .protocol
        .liquidator(&market.sol, &market.usdc, 10_000 * USDC);
    market.protocol.publish(&market.sol, dollars(sol_price));
    (market, bob, liquidator)
}

fn liquidate(
    market: &mut Walkthrough,
    bob: &Borrower,
    liquidator: &Liquidator,
    max_repay: u64,
    min_out: u64,
) -> TransactionResult {
    market.protocol.liquidate(
        &market.sol,
        &market.usdc,
        bob.position,
        liquidator,
        max_repay,
        min_out,
    )
}

#[test]
fn a_healthy_position_cannot_be_liquidated() {
    let (mut market, bob, liquidator) = after_fall(150);

    let result = liquidate(&mut market, &bob, &liquidator, u64::MAX, 0);

    assert_error(result, "PositionHealthy");
}

#[test]
fn price_uncertainty_alone_liquidates_nobody() {
    let (mut market, bob, liquidator) = after_fall(150);
    // Health is exactly 1 at mid, and below 1 at the bottom of the range.
    let wide = Quote {
        confidence: 100_000_000,
        ..dollars(100)
    };
    market.protocol.publish(&market.sol, wide);

    let result = liquidate(&mut market, &bob, &liquidator, u64::MAX, 0);

    assert_error(result, "PositionHealthy");
}

#[test]
fn half_of_the_debt_buys_collateral_with_a_bonus() {
    let (mut market, bob, liquidator) = after_fall(99);

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();

    // 4 000 dollars plus 5% at 99 dollars a SOL.
    let seized = 42_424_242_424;
    let protocol = &market.protocol;
    assert_eq!(protocol.env.balance(&liquidator.debt_token), 6_000 * USDC);
    assert_eq!(protocol.env.balance(&liquidator.collateral_token), seized);
    assert_eq!(
        protocol.position(&bob).collateral_amount,
        100 * SOL - seized
    );
    assert_eq!(
        protocol.pool(&market.sol).total_collateral,
        100 * SOL - seized
    );
    let debt_pool = protocol.pool(&market.usdc);
    assert_eq!(debt_pool.cash, 6_000 * USDC);
    assert_eq!(debt_pool.total_borrows().unwrap(), 4_000 * USDC);
    assert_eq!(
        protocol.position(&bob).scaled_debt,
        debt_pool.total_scaled_debt
    );
}

#[test]
fn the_liquidator_bounds_both_sides_of_the_trade() {
    let (mut market, bob, liquidator) = after_fall(99);
    // 990 dollars plus 5% at 99 dollars is exactly 10.5 SOL.
    let result = liquidate(&mut market, &bob, &liquidator, 990 * USDC, 10_500_000_001);
    assert_error(result, "SlippageExceeded");

    liquidate(&mut market, &bob, &liquidator, 990 * USDC, 10_500_000_000).unwrap();

    assert_eq!(
        market.protocol.env.balance(&liquidator.debt_token),
        9_010 * USDC
    );
}

#[test]
fn an_empty_liquidation_is_refused() {
    let (mut market, bob, liquidator) = after_fall(99);

    let result = liquidate(&mut market, &bob, &liquidator, 0, 0);

    assert_error(result, "ZeroAmount");
}

#[test]
fn a_position_without_debt_cannot_be_liquidated() {
    let (mut market, _, liquidator) = after_fall(99);
    let carol = market.bob(0);

    let result = liquidate(&mut market, &carol, &liquidator, u64::MAX, 0);

    assert_error(result, "NoDebt");
}

#[test]
fn liquidation_needs_fresh_prices() {
    let (mut market, bob, liquidator) = after_fall(99);
    market.protocol.env.set_time(1_000_061);

    let result = liquidate(&mut market, &bob, &liquidator, u64::MAX, 0);

    assert_error(result, "StalePrice");
}

#[test]
fn a_partial_liquidation_cannot_leave_dust() {
    // Health 0.9: the whole debt is open and the collateral covers it.
    let (mut market, bob, liquidator) = after_fall(90);

    let result = liquidate(&mut market, &bob, &liquidator, DEBT - 1, 0);

    assert_error(result, "DustDebtRemaining");
}

#[test]
fn liquidation_is_never_paused() {
    let (mut market, bob, liquidator) = after_fall(99);
    let risk = market.protocol.risk.insecure_clone();
    for pool in [market.sol, market.usdc] {
        market.protocol.set_pause(&pool, PAUSE_ALL, &risk).unwrap();
    }

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();
}

#[test]
fn a_position_can_only_be_liquidated_through_its_own_pools() {
    let (mut market, bob, _) = after_fall(99);
    let swapped = market.protocol.liquidator(&market.usdc, &market.sol, SOL);

    let result = market.protocol.liquidate(
        &market.usdc,
        &market.sol,
        bob.position,
        &swapped,
        u64::MAX,
        0,
    );

    assert_error(result, "PoolMismatch");
}

#[test]
fn debt_beyond_the_collateral_is_written_off_at_once() {
    let (mut market, bob, liquidator) = after_fall(50);

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();

    let paid = 4_761_904_762;
    let protocol = &market.protocol;
    assert_eq!(
        protocol.env.balance(&liquidator.debt_token),
        10_000 * USDC - paid
    );
    assert_eq!(
        protocol.env.balance(&liquidator.collateral_token),
        100 * SOL
    );
    assert_eq!(protocol.position(&bob).scaled_debt, 0);
    assert_eq!(protocol.position(&bob).collateral_amount, 0);
    let pool = protocol.pool(&market.usdc);
    assert_eq!(pool.total_scaled_debt, 0);
    // Lenders bear the loss through the share price.
    assert_eq!(pool.total_assets().unwrap(), 2_000 * USDC + paid);
    market.protocol.close_borrow_position(&bob).unwrap();
}

#[test]
fn reserves_absorb_a_loss_before_lenders_do() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let liquidator = market
        .protocol
        .liquidator(&market.sol, &market.usdc, 10_000 * USDC);
    market.advance_to_day(180);
    market.protocol.publish(&market.sol, dollars(50));

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();

    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.reserves_wad, 0);
    assert_eq!(pool.total_assets().unwrap(), 6_761_904_762);
}

#[test]
fn bad_debt_cannot_be_kept_alive_by_a_crumb_of_collateral() {
    let (mut market, bob, liquidator) = after_fall(50);

    // One unit less than the price of everything would leave 19 lamports behind.
    let result = liquidate(&mut market, &bob, &liquidator, 4_761_904_761, 0);

    assert_error(result, "DustCollateralRemaining");
}

#[test]
fn a_minimum_raised_up_to_a_debt_does_not_open_the_whole_of_it() {
    let (mut market, bob, liquidator) = after_fall(99);
    // The debt now counts as small under the new minimum, which Bob never agreed to.
    market.protocol.set_min_borrow(&market.usdc, DEBT);

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();

    assert_eq!(
        market.protocol.env.balance(&liquidator.debt_token),
        6_000 * USDC
    );
}

#[test]
fn a_raised_minimum_leaves_the_close_factor_in_place() {
    let (mut market, bob, liquidator) = after_fall(99);
    market.protocol.set_min_borrow(&market.usdc, u64::MAX);

    liquidate(&mut market, &bob, &liquidator, u64::MAX, 0).unwrap();

    assert_eq!(
        market.protocol.env.balance(&liquidator.debt_token),
        6_000 * USDC
    );
}
