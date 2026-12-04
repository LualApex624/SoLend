//! Every reason to refuse a price, observed through a collateral withdrawal with debt.

#![allow(clippy::result_large_err)]

mod common;

use anchor_lang::prelude::Pubkey;
use common::{
    assert_error,
    borrower::{walkthrough, Borrower, Walkthrough},
    oracle::{dollars, encode, price_update, Quote},
    protocol::{SOL, USDC},
};
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};

fn indebted() -> (Walkthrough, Borrower) {
    let mut market = walkthrough();
    let bob = market.bob(8_000 * USDC);
    (market, bob)
}

/// Replaces the pinned SOL price account with an altered copy of a valid update.
fn forge_sol_price(market: &mut Walkthrough, alter: impl FnOnce(&mut PriceUpdateV2)) {
    let now = market.protocol.env.now();
    let mut update = price_update(market.sol.feed_id, dollars(150), now);
    alter(&mut update);
    market
        .protocol
        .env
        .forge(market.sol.price, demo_oracle::ID, encode(&update));
}

fn refused_quote(quote: Quote, error: &str) {
    let (mut market, bob) = indebted();
    market.protocol.publish(&market.sol, quote);

    assert_error(market.withdraw_collateral(&bob, SOL), error);
}

#[test]
fn a_debt_cannot_be_checked_without_both_prices() {
    let (mut market, bob) = indebted();

    let result = market
        .protocol
        .withdraw_collateral(&market.sol, &market.usdc, &bob, SOL, None);

    assert_error(result, "MissingOracleAccounts");
}

#[test]
fn a_price_account_owned_by_another_program_is_refused() {
    let (mut market, bob) = indebted();
    let update = price_update(
        market.sol.feed_id,
        dollars(1_000),
        market.protocol.env.now(),
    );
    market
        .protocol
        .env
        .forge(market.sol.price, Pubkey::new_unique(), encode(&update));

    assert_error(
        market.withdraw_collateral(&bob, SOL),
        "InvalidOracleAccount",
    );
}

#[test]
fn only_the_pinned_price_account_is_accepted() {
    let (mut market, bob) = indebted();
    let other = Pubkey::new_unique();
    let update = price_update(
        market.sol.feed_id,
        dollars(1_000),
        market.protocol.env.now(),
    );
    market
        .protocol
        .env
        .forge(other, demo_oracle::ID, encode(&update));
    market.sol.price = other;

    assert_error(
        market.withdraw_collateral(&bob, SOL),
        "InvalidOracleAccount",
    );
}

#[test]
fn an_account_that_is_not_a_price_update_is_refused() {
    let (mut market, bob) = indebted();
    market.protocol.env.forge(
        market.sol.price,
        demo_oracle::ID,
        vec![7; PriceUpdateV2::LEN],
    );

    assert_error(
        market.withdraw_collateral(&bob, SOL),
        "InvalidOracleAccount",
    );
}

#[test]
fn a_partially_verified_price_is_refused() {
    let (mut market, bob) = indebted();
    forge_sol_price(&mut market, |update| {
        update.verification_level = VerificationLevel::Partial { num_signatures: 13 };
    });

    assert_error(market.withdraw_collateral(&bob, SOL), "PriceNotVerified");
}

#[test]
fn a_price_of_another_feed_is_refused() {
    let (mut market, bob) = indebted();
    forge_sol_price(&mut market, |update| {
        update.price_message.feed_id = [9; 32];
    });

    assert_error(market.withdraw_collateral(&bob, SOL), "PriceFeedMismatch");
}

#[test]
fn a_price_is_usable_for_sixty_seconds() {
    let (mut market, bob) = indebted();

    market.protocol.env.set_time(1_000_060);
    market.withdraw_collateral(&bob, SOL).unwrap();

    market.protocol.env.set_time(1_000_061);
    assert_error(market.withdraw_collateral(&bob, SOL), "StalePrice");
}

#[test]
fn the_debt_price_must_be_fresh_too() {
    let (mut market, bob) = indebted();
    market.protocol.env.set_time(1_000_061);
    market.protocol.publish(&market.sol, dollars(150));

    assert_error(market.withdraw_collateral(&bob, SOL), "StalePrice");
}

#[test]
fn a_price_must_be_positive() {
    for price in [0, -150] {
        let quote = Quote {
            price,
            confidence: 0,
            exponent: -8,
        };
        refused_quote(quote, "InvalidPrice");
    }
}

#[test]
fn an_unreasonable_exponent_is_refused() {
    for exponent in [-19, 13] {
        let quote = Quote {
            price: 150,
            confidence: 0,
            exponent,
        };
        refused_quote(quote, "InvalidPrice");
    }
}

#[test]
fn an_uncertain_price_is_refused_beyond_two_percent() {
    let at_the_bound = Quote {
        confidence: 300_000_000,
        ..dollars(150)
    };
    let (mut market, bob) = indebted();
    market.protocol.publish(&market.sol, at_the_bound);
    market.withdraw_collateral(&bob, SOL).unwrap();

    refused_quote(
        Quote {
            confidence: 300_000_001,
            ..dollars(150)
        },
        "ConfidenceTooWide",
    );
}

#[test]
fn only_its_authority_rewrites_a_demo_price() {
    let (mut market, _) = indebted();
    let stranger = market.protocol.env.funded_keypair();

    let result = market
        .protocol
        .try_set_price(&stranger, &market.sol, dollars(1_000_000));

    assert_error(result, "ConstraintSeeds");
}
