//! Borrowing and repaying, with the figures of the walkthrough in `workflow/`.

#![allow(clippy::result_large_err)]

mod common;

use common::{
    assert_error,
    borrower::walkthrough,
    oracle::dollars,
    protocol::{sol_config, usdc_config, Protocol, SOL, USDC},
};
use solana_signer::Signer;
use solend::state::{PAUSE_ALL, PAUSE_BORROW};

/// Most USDC that 100 SOL back at 150 dollars, prices taken against the borrower.
const BORROW_LIMIT: u64 = 10_479_020_979;
const INDEX_AT_DAY_180: u128 = 1_049_315_068_493_150_685;
const DEBT_AT_DAY_180: u64 = 8_394_520_548;

#[test]
fn borrowing_sends_tokens_and_records_the_debt() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);

    let protocol = &market.protocol;
    assert_eq!(protocol.env.balance(&bob.debt_token), 8_000 * USDC);
    assert_eq!(
        protocol.env.balance(&market.usdc.liquidity_vault),
        2_000 * USDC
    );
    let pool = protocol.pool(&market.usdc);
    assert_eq!(pool.cash, 2_000 * USDC);
    assert_eq!(pool.total_borrows().unwrap(), 8_000 * USDC);
    assert_eq!(protocol.position(&bob).scaled_debt, pool.total_scaled_debt);
}

#[test]
fn the_borrow_limit_is_exact_and_counts_existing_debt() {
    let mut market = walkthrough();
    let carol = market.protocol.lender(&market.usdc, 10_000 * USDC);
    market
        .protocol
        .deposit(&market.usdc, &carol, 10_000 * USDC)
        .unwrap();
    let bob = market.bob(8_000 * USDC);
    let remaining = BORROW_LIMIT - 8_000 * USDC;

    let result = market.borrow(&bob, remaining + 1);
    assert_error(result, "ExceedsBorrowLimit");

    market.borrow(&bob, remaining).unwrap();
}

#[test]
fn nothing_can_be_borrowed_without_collateral() {
    let mut market = walkthrough();
    let carol = market.protocol.borrower(&market.sol, &market.usdc, 0);

    let result = market.borrow(&carol, 10 * USDC);

    assert_error(result, "ExceedsBorrowLimit");
}

#[test]
fn an_empty_borrow_is_refused() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    assert_error(market.borrow(&bob, 0), "ZeroAmount");
}

#[test]
fn a_pause_stops_new_borrows() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let risk = market.protocol.risk.insecure_clone();
    market
        .protocol
        .set_pause(&market.usdc, PAUSE_BORROW, &risk)
        .unwrap();

    assert_error(market.borrow(&bob, 100 * USDC), "BorrowPaused");
}

#[test]
fn a_pool_cannot_lend_more_than_its_cash() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let result = market.borrow(&bob, 10_000 * USDC + 1);

    assert_error(result, "InsufficientLiquidity");
}

#[test]
fn the_borrow_cap_limits_the_whole_pool() {
    let mut protocol = Protocol::new();
    let mut config = usdc_config();
    config.risk.borrow_cap = 500 * USDC;
    let usdc = protocol.add_pool(6, config);
    let sol = protocol.add_pool(9, sol_config());
    let alice = protocol.lender(&usdc, 1_000 * USDC);
    protocol.deposit(&usdc, &alice, 1_000 * USDC).unwrap();
    protocol.publish(&sol, dollars(150));
    protocol.publish(&usdc, dollars(1));
    let bob = protocol.borrower(&sol, &usdc, 100 * SOL);
    protocol.deposit_collateral(&sol, &bob, 100 * SOL).unwrap();

    protocol.borrow(&sol, &usdc, &bob, 500 * USDC).unwrap();
    let result = protocol.borrow(&sol, &usdc, &bob, 1);

    assert_error(result, "BorrowCapExceeded");
}

#[test]
fn a_debt_below_the_minimum_is_refused() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let result = market.borrow(&bob, 10 * USDC - 1);

    assert_error(result, "BorrowTooSmall");
}

#[test]
fn borrowing_needs_fresh_prices() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    market.protocol.env.set_time(1_000_061);

    assert_error(market.borrow(&bob, 100 * USDC), "StalePrice");
}

#[test]
fn a_stranger_cannot_borrow_against_a_position() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let mut thief = market.protocol.borrower(&market.sol, &market.usdc, 0);
    thief.position = bob.position;

    assert_error(market.borrow(&thief, 100 * USDC), "ConstraintSeeds");
}

#[test]
fn interest_raises_the_debt_and_a_partial_repayment_lowers_it() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    market.advance_to_day(180);

    market.repay(&bob, 2_000 * USDC).unwrap();

    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.borrow_index, INDEX_AT_DAY_180);
    assert_eq!(pool.total_borrows().unwrap(), 6_394_520_548);
    assert_eq!(pool.cash, 4_000 * USDC);
    assert_eq!(pool.total_assets().unwrap(), 10_355_068_493);
}

#[test]
fn repaying_everything_takes_exactly_what_is_owed() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    market.advance_to_day(180);
    market.protocol.env.donate(&bob.debt_token, 1_000 * USDC);

    market.repay(&bob, u64::MAX).unwrap();

    assert_eq!(
        market.protocol.env.balance(&bob.debt_token),
        9_000 * USDC - DEBT_AT_DAY_180
    );
    assert_eq!(market.protocol.position(&bob).scaled_debt, 0);
    assert_eq!(market.protocol.pool(&market.usdc).total_scaled_debt, 0);
}

#[test]
fn anyone_may_repay_even_when_paused_and_without_prices() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    let risk = market.protocol.risk.insecure_clone();
    market
        .protocol
        .set_pause(&market.usdc, PAUSE_ALL, &risk)
        .unwrap();
    market.protocol.env.set_time(5_000_000);
    let friend = market.protocol.env.funded_keypair();
    let wallet =
        market
            .protocol
            .env
            .create_token_account(market.usdc.mint, friend.pubkey(), 500 * USDC);

    market
        .protocol
        .repay(&market.usdc, bob.position, &friend, wallet, 500 * USDC)
        .unwrap();

    assert_eq!(market.protocol.env.balance(&wallet), 0);
}

#[test]
fn an_empty_repayment_is_refused() {
    let mut market = walkthrough();
    let bob = market.bob(100 * USDC);

    assert_error(market.repay(&bob, 0), "ZeroAmount");
}

#[test]
fn there_must_be_a_debt_to_repay() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    assert_error(market.repay(&bob, 1), "NoDebt");
}

#[test]
fn a_repayment_cannot_leave_dust_behind() {
    let mut market = walkthrough();
    let bob = market.bob(100 * USDC);

    let result = market.repay(&bob, 90 * USDC + 1);
    assert_error(result, "DustDebtRemaining");

    market.repay(&bob, 90 * USDC).unwrap();
}

#[test]
fn a_repayment_must_target_the_pool_that_lent() {
    let mut market = walkthrough();
    let bob = market.bob(100 * USDC);

    let result = market.protocol.repay(
        &market.sol,
        bob.position,
        &bob.keypair,
        bob.collateral_token,
        1,
    );

    assert_error(result, "PoolMismatch");
}

#[test]
fn lent_funds_cannot_be_withdrawn() {
    let mut market = walkthrough();
    market.bob(8_000 * USDC);
    let shares = market.protocol.shares(&market.alice);

    let result = market
        .protocol
        .withdraw(&market.usdc, &market.alice, shares);

    assert_error(result, "InsufficientLiquidity");
}

#[test]
fn reserves_grow_with_interest_and_go_to_the_admin() {
    let mut market = walkthrough();
    market.bob(8_000 * USDC);
    market.advance_to_day(180);
    let admin = market.protocol.admin.insecure_clone();
    let treasury = market
        .protocol
        .env
        .create_token_account(market.usdc.mint, admin.pubkey(), 0);

    let result = market
        .protocol
        .collect_reserves(&market.usdc, treasury, 39_452_055, &admin);
    assert_error(result, "InsufficientReserves");

    market
        .protocol
        .collect_reserves(&market.usdc, treasury, 39_452_054, &admin)
        .unwrap();
    assert_eq!(market.protocol.env.balance(&treasury), 39_452_054);
}

#[test]
fn a_raised_minimum_never_blocks_a_partial_repayment() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    market.protocol.set_min_borrow(&market.usdc, u64::MAX);

    market.repay(&bob, 1_000 * USDC).unwrap();

    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.total_borrows().unwrap(), 7_000 * USDC);
    // New debt still has to reach the new minimum.
    assert_error(market.borrow(&bob, 1), "BorrowTooSmall");
}

#[test]
fn a_minimum_raised_up_to_a_debt_leaves_it_free_to_shrink() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    market.protocol.set_min_borrow(&market.usdc, 8_000 * USDC);

    market.repay(&bob, 1_000 * USDC).unwrap();

    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.total_borrows().unwrap(), 7_000 * USDC);
}

#[test]
fn borrowing_again_accepts_the_minimum_of_the_day() {
    let mut market = walkthrough();
    let bob = market.bob(7_000 * USDC);
    market.protocol.set_min_borrow(&market.usdc, 8_000 * USDC);

    market.borrow(&bob, 1_000 * USDC).unwrap();

    assert_error(market.repay(&bob, 1_000 * USDC), "DustDebtRemaining");
}

#[test]
fn a_lowered_minimum_helps_open_debts_at_once() {
    let mut market = walkthrough();
    market.protocol.set_min_borrow(&market.usdc, 8_000 * USDC);
    let bob = market.bob(8_000 * USDC);
    market.protocol.set_min_borrow(&market.usdc, 1_000 * USDC);

    market.repay(&bob, 7_000 * USDC).unwrap();
}
