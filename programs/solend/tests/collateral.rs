#![allow(clippy::result_large_err)]

mod common;

use common::{
    assert_error,
    borrower::walkthrough,
    protocol::{sol_config, Protocol, SOL, USDC},
};
use solend::state::{PAUSE_ALL, PAUSE_COLLATERAL};

/// Most SOL Bob can take back while owing 8 000 USDC at 150 dollars.
const FREE_COLLATERAL: u64 = 23_656_990_323;

#[test]
fn a_position_needs_two_different_pools() {
    let mut market = walkthrough();
    let owner = market.protocol.env.funded_keypair();

    let result = market
        .protocol
        .open_borrow_position(&market.sol, &market.sol, &owner);

    assert_error(result, "SamePool");
}

#[test]
fn both_pools_of_a_position_belong_to_one_market() {
    let mut market = walkthrough();
    let mut other = Protocol::new();
    let foreign = other.add_pool(9, sol_config());
    let account = other.env.svm.get_account(&foreign.pool).unwrap();
    market
        .protocol
        .env
        .svm
        .set_account(foreign.pool, account)
        .unwrap();
    let owner = market.protocol.env.funded_keypair();

    let result = market
        .protocol
        .open_borrow_position(&foreign, &market.usdc, &owner);

    assert_error(result, "PoolMismatch");
}

#[test]
fn deposited_collateral_sits_in_its_own_vault() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let protocol = &market.protocol;
    assert_eq!(protocol.position(&bob).collateral_amount, 100 * SOL);
    assert_eq!(protocol.pool(&market.sol).total_collateral, 100 * SOL);
    assert_eq!(protocol.pool(&market.sol).cash, 0);
    assert_eq!(
        protocol.env.balance(&market.sol.collateral_vault),
        100 * SOL
    );
    assert_eq!(protocol.env.balance(&bob.collateral_token), 0);
}

#[test]
fn an_empty_collateral_deposit_is_refused() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let result = market.protocol.deposit_collateral(&market.sol, &bob, 0);

    assert_error(result, "ZeroAmount");
}

#[test]
fn an_asset_without_threshold_cannot_secure_a_loan() {
    let mut market = walkthrough();
    let carol = market
        .protocol
        .borrower(&market.usdc, &market.sol, 100 * USDC);

    let result = market
        .protocol
        .deposit_collateral(&market.usdc, &carol, 100 * USDC);

    assert_error(result, "NotACollateral");
}

#[test]
fn the_collateral_cap_is_enforced() {
    let mut protocol = Protocol::new();
    let mut config = sol_config();
    config.risk.collateral_cap = 50 * SOL;
    let sol = protocol.add_pool(9, config);
    let usdc = protocol.add_pool(6, common::protocol::usdc_config());
    let bob = protocol.borrower(&sol, &usdc, 100 * SOL);

    protocol.deposit_collateral(&sol, &bob, 50 * SOL).unwrap();
    let result = protocol.deposit_collateral(&sol, &bob, 1);

    assert_error(result, "CollateralCapExceeded");
}

#[test]
fn pausing_collateral_blocks_new_deposits_only() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let risk = market.protocol.risk.insecure_clone();
    market
        .protocol
        .set_pause(&market.sol, PAUSE_COLLATERAL, &risk)
        .unwrap();

    let result = market.protocol.deposit_collateral(&market.sol, &bob, 1);

    assert_error(result, "CollateralPaused");
    market.withdraw_collateral(&bob, SOL).unwrap();
}

#[test]
fn without_debt_collateral_leaves_with_no_price_even_when_paused() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let risk = market.protocol.risk.insecure_clone();
    market
        .protocol
        .set_pause(&market.sol, PAUSE_ALL, &risk)
        .unwrap();
    market.protocol.env.set_time(9_000_000);

    market
        .protocol
        .withdraw_collateral(&market.sol, &market.usdc, &bob, 100 * SOL, None)
        .unwrap();

    assert_eq!(
        market.protocol.env.balance(&bob.collateral_token),
        100 * SOL
    );
    assert_eq!(market.protocol.pool(&market.sol).total_collateral, 0);
}

#[test]
fn nobody_withdraws_more_than_they_deposited() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let result = market.withdraw_collateral(&bob, 100 * SOL + 1);

    assert_error(result, "InsufficientCollateral");
}

#[test]
fn a_stranger_cannot_withdraw_from_a_position() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let mut thief = market.protocol.borrower(&market.sol, &market.usdc, 0);
    thief.position = bob.position;

    let result = market.withdraw_collateral(&thief, SOL);

    assert_error(result, "ConstraintSeeds");
}

#[test]
fn an_indebted_borrower_may_withdraw_exactly_down_to_the_loan_to_value() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);

    let result = market.withdraw_collateral(&bob, FREE_COLLATERAL + 1);
    assert_error(result, "ExceedsBorrowLimit");

    market.withdraw_collateral(&bob, FREE_COLLATERAL).unwrap();
    assert_eq!(
        market.protocol.position(&bob).collateral_amount,
        100 * SOL - FREE_COLLATERAL
    );
}

#[test]
fn interest_is_accrued_before_the_limit_is_checked() {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    market.protocol.env.set_time(1_086_400);
    market
        .protocol
        .publish(&market.sol, common::oracle::dollars(150));
    market
        .protocol
        .publish(&market.usdc, common::oracle::dollars(1));

    let result = market.withdraw_collateral(&bob, FREE_COLLATERAL);
    assert_error(result, "ExceedsBorrowLimit");

    market.withdraw_collateral(&bob, SOL).unwrap();
    assert_eq!(
        market.protocol.pool(&market.usdc).last_accrual_ts,
        1_086_400
    );
}

#[test]
fn only_an_empty_position_can_be_closed() {
    let mut market = walkthrough();
    let bob = market.bob(0);

    let result = market.protocol.close_borrow_position(&bob);
    assert_error(result, "PositionNotEmpty");

    market.withdraw_collateral(&bob, 100 * SOL).unwrap();
    market.protocol.close_borrow_position(&bob).unwrap();
    assert!(market
        .protocol
        .env
        .svm
        .get_account(&bob.position)
        .is_none_or(|account| account.data.is_empty()));
}

#[test]
fn a_position_with_debt_cannot_be_closed() {
    let mut market = walkthrough();
    let carol = market.protocol.borrower(&market.sol, &market.usdc, 0);
    market.protocol.force_debt(&market.usdc, &carol, 10 * USDC);

    let result = market.protocol.close_borrow_position(&carol);

    assert_error(result, "PositionNotEmpty");
}
