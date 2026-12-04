//! The walkthrough of `workflow/01-workflow-complet.md`, figure by figure.

#![allow(clippy::result_large_err)]

mod common;

use common::{
    borrower::{walkthrough, Borrower, Walkthrough},
    instruction,
    liquidator::Liquidator,
    oracle::{dollars, Quote},
    protocol::{sol_config, SOL, USDC},
};
use solana_signer::Signer;
use solend::state::RiskConfig;
use solend_math::health::{self, Asset, Price};

const DAY: i64 = 86_400;
const START: i64 = 1_000_000;

fn sol_at(dollars: u64) -> Quote {
    common::oracle::dollars(dollars)
}

fn health_of(market: &Walkthrough, bob: &Borrower, sol_dollars: u64) -> u128 {
    let asset = |dollars: u64, decimals| Asset {
        price: Price::from_oracle(dollars * 100_000_000, 0, -8).unwrap(),
        decimals,
    };
    let position = market.protocol.position(bob);
    let pool = market.protocol.pool(&market.usdc);
    let owed = solend_math::debt::debt_amount(position.scaled_debt, pool.borrow_index).unwrap();
    health::health_factor(
        position.collateral_amount,
        &asset(sol_dollars, 9),
        market
            .protocol
            .pool(&market.sol)
            .risk
            .liquidation_threshold_bps,
        owed,
        &asset(1, 6),
    )
    .unwrap()
    .unwrap()
}

/// Days 0 to 210: deposit, borrow, interest, partial repayment and partial exit.
fn until_day_210() -> (Walkthrough, Borrower, Liquidator) {
    let mut market = walkthrough();
    assert_eq!(
        market.protocol.shares(&market.alice),
        10_000_000_000_000_000
    );

    let bob = market.bob(8_000 * USDC);

    market.protocol.env.set_time(START + 180 * DAY);
    market.repay(&bob, 2_000 * USDC).unwrap();
    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.borrow_index, 1_049_315_068_493_150_685);
    assert_eq!(pool.total_borrows().unwrap(), 6_394_520_548);
    assert_eq!(pool.total_assets().unwrap(), 10_355_068_493);

    let cash_before = market.protocol.env.balance(&market.alice.token);
    market
        .protocol
        .withdraw(&market.usdc, &market.alice, 965_710_657_229_768)
        .unwrap();
    assert_eq!(
        market.protocol.env.balance(&market.alice.token) - cash_before,
        1_000 * USDC
    );

    market.protocol.env.set_time(START + 210 * DAY);
    let accrue = instruction(
        solend::ID,
        solend::accounts::AccrueInterest {
            pool: market.usdc.pool,
        },
        solend::instruction::AccrueInterest {},
    );
    let payer = market.protocol.admin.insecure_clone();
    market.protocol.env.send(&[accrue], &[&payer]).unwrap();
    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.borrow_index, 1_056_910_369_596_573_109);
    assert_eq!(pool.total_borrows().unwrap(), 6_440_806_274);
    assert_eq!(pool.reserves_wad, 44_080_627_320_731_497_769_285_096);
    assert_eq!(pool.total_assets().unwrap(), 9_396_725_646);
    assert_eq!(pool.cash, 3_000 * USDC);

    let liquidator = market
        .protocol
        .liquidator(&market.sol, &market.usdc, 10_000 * USDC);
    market.protocol.publish(&market.usdc, dollars(1));
    (market, bob, liquidator)
}

#[test]
fn scenario_with_a_recoverable_liquidation() {
    let (mut market, bob, liquidator) = until_day_210();
    market.protocol.publish(&market.sol, sol_at(78));
    assert_eq!(health_of(&market, &bob, 78), 968_822_804_869_848_814);

    market
        .protocol
        .liquidate(
            &market.sol,
            &market.usdc,
            bob.position,
            &liquidator,
            u64::MAX,
            0,
        )
        .unwrap();
    assert_eq!(
        market.protocol.env.balance(&liquidator.debt_token),
        10_000 * USDC - 3_220_403_137
    );
    assert_eq!(
        market.protocol.env.balance(&liquidator.collateral_token),
        43_351_580_690
    );
    assert_eq!(
        market.protocol.position(&bob).collateral_amount,
        56_648_419_310
    );
    assert_eq!(health_of(&market, &bob, 78), 1_097_645_609_747_150_112);

    // The risk authority tightens SOL by three points.
    let tighter = RiskConfig {
        ltv_bps: 6_700,
        liquidation_threshold_bps: 7_700,
        ..sol_config().risk
    };
    let update = instruction(
        solend::ID,
        solend::accounts::UpdateRiskConfig {
            authority: market.protocol.risk.pubkey(),
            market: market.protocol.market,
            pool: market.sol.pool,
        },
        solend::instruction::UpdateRiskConfig { risk: tighter },
    );
    let risk = market.protocol.risk.insecure_clone();
    market.protocol.env.send(&[update], &[&risk]).unwrap();
    assert_eq!(health_of(&market, &bob, 78), 1_056_483_899_381_631_983);

    market.protocol.env.set_time(START + 240 * DAY);
    let before = market.protocol.env.balance(&bob.debt_token);
    market.repay(&bob, u64::MAX).unwrap();
    assert_eq!(
        before - market.protocol.env.balance(&bob.debt_token),
        3_234_725_953
    );
    // No debt left, so no price is needed even though both are 30 days old.
    market
        .protocol
        .withdraw_collateral(&market.sol, &market.usdc, &bob, 56_648_419_310, None)
        .unwrap();
    market.protocol.close_borrow_position(&bob).unwrap();
    assert_eq!(
        market.protocol.env.balance(&bob.collateral_token),
        56_648_419_310
    );

    let admin = market.protocol.admin.insecure_clone();
    let treasury = market
        .protocol
        .env
        .create_token_account(market.usdc.mint, admin.pubkey(), 0);
    market
        .protocol
        .collect_reserves(&market.usdc, treasury, 45_512_908, &admin)
        .unwrap();

    let before = market.protocol.env.balance(&market.alice.token);
    let shares = market.protocol.shares(&market.alice);
    market
        .protocol
        .withdraw(&market.usdc, &market.alice, shares)
        .unwrap();
    assert_eq!(
        market.protocol.env.balance(&market.alice.token) - before,
        9_409_616_180
    );
    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.cash, 2);
    assert_eq!(pool.total_shares, 0);
    assert_eq!(pool.total_scaled_debt, 0);
    assert_eq!(pool.reserves_wad, 935_106_440_906_880_115);
    assert_eq!(market.protocol.pool(&market.sol).total_collateral, 0);
    assert_eq!(market.protocol.env.balance(&market.sol.collateral_vault), 0);
    assert_eq!(
        market.protocol.env.balance(&bob.collateral_token),
        100 * SOL - 43_351_580_690
    );
}

#[test]
fn scenario_with_bad_debt() {
    let (mut market, bob, liquidator) = until_day_210();
    market.protocol.publish(&market.sol, sol_at(50));

    market
        .protocol
        .liquidate(
            &market.sol,
            &market.usdc,
            bob.position,
            &liquidator,
            u64::MAX,
            0,
        )
        .unwrap();

    let paid = 4_761_904_762;
    assert_eq!(
        market.protocol.env.balance(&liquidator.debt_token),
        10_000 * USDC - paid
    );
    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.total_scaled_debt, 0);
    assert_eq!(pool.reserves_wad, 0);
    // Lenders owned 9 396.725646 before: reserves covered 44 of the 1 679 lost.
    assert_eq!(pool.total_assets().unwrap(), 3_000 * USDC + paid);
    assert_eq!(9_396_725_646 - pool.total_assets().unwrap(), 1_634_820_884);
}
