//! What an attacker would try: look alike accounts, other markets, skipped interest.

#![allow(clippy::result_large_err)]

mod common;

use anchor_lang::{prelude::Pubkey, system_program};
use anchor_spl::token_2022;
use common::{
    assert_error,
    borrower::{walkthrough, Walkthrough},
    instruction, market_address,
    oracle::dollars,
    protocol::{sol_config, usdc_config, walkthrough_rate_model, PoolKeys, Protocol, SOL, USDC},
};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solend::state::RateModel;

const DEBT: u64 = 8_000 * USDC;
const DAY_180: i64 = 180;
const INDEX_AT_DAY_180: u128 = 1_049_315_068_493_150_685;

/// The same pool, except that its vaults belong to the attacker.
fn with_look_alike_vaults(market: &mut Walkthrough, keys: PoolKeys, owner: Pubkey) -> PoolKeys {
    let env = &mut market.protocol.env;
    PoolKeys {
        liquidity_vault: env.create_token_account(keys.mint, owner, 1_000_000 * SOL),
        collateral_vault: env.create_token_account(keys.mint, owner, 1_000_000 * SOL),
        ..keys
    }
}

/// A second market of the same admin, with the same oracle.
fn another_market(protocol: &mut Protocol) -> Pubkey {
    let admin = protocol.admin.insecure_clone();
    let market = market_address(&admin.pubkey(), 1);
    let ix = initialize_market_ix(&admin, 1, market);
    protocol.env.send(&[ix], &[&admin]).unwrap();
    market
}

fn initialize_market_ix(
    creator: &Keypair,
    market_id: u16,
    market: Pubkey,
) -> anchor_lang::solana_program::instruction::Instruction {
    instruction(
        solend::ID,
        solend::accounts::InitializeMarket {
            creator: creator.pubkey(),
            market,
            system_program: system_program::ID,
        },
        solend::instruction::InitializeMarket {
            market_id,
            risk_authority: creator.pubkey(),
            oracle_program: demo_oracle::ID,
        },
    )
}

#[test]
fn lender_actions_refuse_a_look_alike_vault() {
    let mut market = walkthrough();
    let attacker = Pubkey::new_unique();
    let usdc = market.usdc;
    let fake = with_look_alike_vaults(&mut market, usdc, attacker);
    let carol = market.protocol.lender(&market.usdc, 100 * USDC);

    let result = market.protocol.deposit(&fake, &carol, 100 * USDC);
    assert_error(result, "ConstraintHasOne");

    let alice = market.alice;
    let result = market.protocol.withdraw(&fake, &alice, 1);
    assert_error(result, "ConstraintHasOne");
}

#[test]
fn borrowing_and_repaying_refuse_a_look_alike_vault() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let usdc = market.usdc;
    let fake = with_look_alike_vaults(&mut market, usdc, bob.keypair.pubkey());
    let sol = market.sol;

    let result = market.protocol.borrow(&sol, &fake, &bob, 10 * USDC);
    assert_error(result, "ConstraintHasOne");

    let result = market
        .protocol
        .repay(&fake, bob.position, &bob.keypair, bob.debt_token, DEBT);
    assert_error(result, "ConstraintHasOne");
}

#[test]
fn collateral_moves_only_through_the_pool_vault() {
    let mut market = walkthrough();
    let bob = market.bob(0);
    let sol = market.sol;
    let fake = with_look_alike_vaults(&mut market, sol, bob.keypair.pubkey());
    let usdc = market.usdc;

    let result = market.protocol.deposit_collateral(&fake, &bob, SOL);
    assert_error(result, "ConstraintHasOne");

    let result = market
        .protocol
        .withdraw_collateral(&fake, &usdc, &bob, SOL, None);
    assert_error(result, "ConstraintHasOne");
}

#[test]
fn liquidation_refuses_a_look_alike_vault_on_either_side() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let liquidator = market.protocol.liquidator(&market.sol, &market.usdc, DEBT);
    market.protocol.publish(&market.sol, dollars(99));
    let attacker = liquidator.keypair.pubkey();
    let (sol, usdc) = (market.sol, market.usdc);
    let fake_sol = with_look_alike_vaults(&mut market, sol, attacker);
    let fake_usdc = with_look_alike_vaults(&mut market, usdc, attacker);

    for (collateral, debt) in [(fake_sol, usdc), (sol, fake_usdc)] {
        let result =
            market
                .protocol
                .liquidate(&collateral, &debt, bob.position, &liquidator, u64::MAX, 0);
        assert_error(result, "ConstraintHasOne");
    }
}

#[test]
fn a_vault_cannot_pay_a_debt_to_itself() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let vault = market.usdc.liquidity_vault;

    let result = market.protocol.repay(
        &market.usdc,
        bob.position,
        &bob.keypair,
        vault,
        1_000 * USDC,
    );

    assert!(result.is_err(), "the borrower cannot sign for the vault");
    assert_eq!(
        market.protocol.pool(&market.usdc).total_borrows().unwrap(),
        DEBT
    );
}

#[test]
fn another_market_cannot_stand_in_for_the_pools_own() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let other = another_market(&mut market.protocol);
    market.protocol.market = other;

    let result = market.borrow(&bob, 10 * USDC);
    assert_error(result, "ConstraintHasOne");

    let result = market.withdraw_collateral(&bob, SOL);
    assert_error(result, "ConstraintHasOne");
}

#[test]
fn a_market_cannot_be_initialized_twice() {
    let mut protocol = Protocol::new();
    let admin = protocol.admin.insecure_clone();
    let thief = initialize_market_ix(&admin, 0, protocol.market);

    let result = protocol.env.send(&[thief], &[&admin]);

    assert!(result.is_err());
    let state: solend::state::Market = protocol.env.account(&protocol.market);
    assert_eq!(state.risk_authority, protocol.risk.pubkey());
    assert_eq!((state.creator, state.market_id), (admin.pubkey(), 0));
}

#[test]
fn strangers_cannot_collect_reserves() {
    let mut market = walkthrough();
    let _bob = market.bob(DEBT);
    market.advance_to_day(DAY_180);
    let stranger = market.protocol.env.funded_keypair();
    let destination =
        market
            .protocol
            .env
            .create_token_account(market.usdc.mint, stranger.pubkey(), 0);

    let result = market
        .protocol
        .collect_reserves(&market.usdc, destination, 1, &stranger);

    assert_error(result, "Unauthorized");
}

#[test]
fn a_withdrawal_honours_the_minimum_the_lender_set() {
    let mut market = walkthrough();
    let alice = market.alice;
    let shares = market.protocol.shares(&alice);
    let ix = instruction(
        solend::ID,
        solend::accounts::LenderAction {
            owner: alice.keypair.pubkey(),
            pool: market.usdc.pool,
            position: alice.position,
            mint: market.usdc.mint,
            liquidity_vault: market.usdc.liquidity_vault,
            owner_token: alice.token,
            token_program: anchor_spl::token::ID,
        },
        solend::instruction::Withdraw {
            shares,
            min_amount_out: 10_000 * USDC + 1,
        },
    );

    let result = market.protocol.env.send(&[ix], &[&alice.keypair]);

    assert_error(result, "SlippageExceeded");
}

#[test]
fn an_oracle_other_than_pyth_needs_a_pinned_price_account() {
    let mut protocol = Protocol::new();
    let mint = protocol.env.create_mint(6);
    let config = usdc_config();
    let keys = protocol.pool_keys(mint, config.price_feed_id);
    let ix = protocol.initialize_pool_ix(protocol.admin.pubkey(), &keys, config);

    let admin = protocol.admin.insecure_clone();
    let result = protocol.env.send(&[ix], &[&admin]);

    assert_error(result, "PriceAccountRequired");
}

#[test]
fn a_token_2022_mint_cannot_open_a_pool() {
    let mut protocol = Protocol::new();
    let mint = protocol.env.create_mint(9);
    let mut account = protocol.env.svm.get_account(&mint).unwrap();
    account.owner = token_2022::ID;
    protocol.env.svm.set_account(mint, account).unwrap();
    let mut config = sol_config();
    let keys = protocol.pool_keys(mint, config.price_feed_id);
    config.price_account = keys.price;
    let ix = protocol.initialize_pool_ix(protocol.admin.pubkey(), &keys, config);

    let admin = protocol.admin.insecure_clone();
    let result = protocol.env.send(&[ix], &[&admin]);

    assert_error(result, "AccountOwnedByWrongProgram");
}

#[test]
fn a_new_rate_model_does_not_rewrite_the_past() {
    let mut market = walkthrough();
    let _bob = market.bob(DEBT);
    market.advance_to_day(DAY_180);
    let free = RateModel {
        base_rate_bps: 0,
        slope1_bps: 0,
        slope2_bps: 0,
        ..walkthrough_rate_model()
    };
    let admin = market.protocol.admin.insecure_clone();

    market
        .protocol
        .update_rate_model(&market.usdc, free, &admin)
        .unwrap();

    assert_eq!(
        market.protocol.pool(&market.usdc).borrow_index,
        INDEX_AT_DAY_180
    );
}

#[test]
fn borrowing_brings_the_pool_up_to_date_first() {
    let mut market = walkthrough();
    let _bob = market.bob(DEBT);
    market.advance_to_day(DAY_180);
    let carol = market.bob(100 * USDC);

    let pool = market.protocol.pool(&market.usdc);
    assert_eq!(pool.last_accrual_ts, market.protocol.env.now());
    assert_eq!(pool.borrow_index, INDEX_AT_DAY_180);
    // Her debt starts at what she received, not at what was lent long ago.
    let scaled = market.protocol.position(&carol).scaled_debt;
    let owed = solend_math::debt::debt_amount(scaled, pool.borrow_index).unwrap();
    assert!((100 * USDC..=100 * USDC + 1).contains(&owed), "owes {owed}");
}

#[test]
fn liquidation_counts_the_interest_nobody_had_booked() {
    let mut market = walkthrough();
    let bob = market.bob(DEBT);
    let liquidator = market.protocol.liquidator(&market.sol, &market.usdc, DEBT);
    market.advance_to_day(DAY_180);
    // At 100 dollars the health is exactly 1 on the debt as last recorded.
    market.protocol.publish(&market.sol, dollars(100));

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
}

#[test]
fn the_borrow_cap_counts_every_borrower() {
    let mut market = walkthrough();
    let _bob = market.bob(6_000 * USDC);
    let carol = market.bob(0);
    let mut risk = market.protocol.pool(&market.usdc).risk;
    risk.borrow_cap = 7_000 * USDC;
    let authority = market.protocol.risk.insecure_clone();
    market
        .protocol
        .update_risk(&market.usdc, risk, &authority)
        .unwrap();

    let result = market.borrow(&carol, 1_000 * USDC + 1);
    assert_error(result, "BorrowCapExceeded");

    market.borrow(&carol, 1_000 * USDC).unwrap();
}

#[test]
fn a_small_loss_leaves_lenders_whole_and_keeps_the_rest_of_the_reserves() {
    let mut market = walkthrough();
    let _bob = market.bob(DEBT);
    market.advance_to_day(DAY_180);
    // Carol locks 0.4 SOL for 40 USDC, far less than the reserves already earned.
    let carol = market.protocol.borrower(&market.sol, &market.usdc, SOL);
    market
        .protocol
        .deposit_collateral(&market.sol, &carol, 4 * SOL / 10)
        .unwrap();
    market.borrow(&carol, 40 * USDC).unwrap();
    let liquidator = market
        .protocol
        .liquidator(&market.sol, &market.usdc, 100 * USDC);
    market.protocol.publish(&market.sol, dollars(60));
    let before = market.protocol.pool(&market.usdc);

    market
        .protocol
        .liquidate(
            &market.sol,
            &market.usdc,
            carol.position,
            &liquidator,
            u64::MAX,
            0,
        )
        .unwrap();

    let after = market.protocol.pool(&market.usdc);
    assert_eq!(market.protocol.position(&carol).scaled_debt, 0);
    assert!(after.reserves_wad > 0 && after.reserves_wad < before.reserves_wad);
    let drift = after
        .total_assets()
        .unwrap()
        .abs_diff(before.total_assets().unwrap());
    assert!(drift <= 1, "lenders moved by {drift}");
}
