#![allow(clippy::result_large_err)]

mod common;

use anchor_lang::prelude::Pubkey;
use common::{assert_error, protocol::*};
use solana_signer::Signer;
use solend::state::{PAUSE_ALL, PAUSE_DEPOSIT};

const FIRST_SHARES: u128 = 10_000_000_000_000_000;

fn pool_with_lender() -> (Protocol, PoolKeys, Lender) {
    let mut protocol = Protocol::new();
    let pool = protocol.add_pool(6, usdc_config());
    let alice = protocol.lender(&pool, 20_000 * USDC);
    (protocol, pool, alice)
}

#[test]
fn a_new_pool_starts_at_index_one_with_two_vaults() {
    let mut protocol = Protocol::new();
    let keys = protocol.add_pool(6, usdc_config());
    let pool = protocol.pool(&keys);
    assert_eq!(pool.borrow_index, solend_math::WAD);
    assert_eq!(pool.liquidity_vault, keys.liquidity_vault);
    assert_eq!(pool.collateral_vault, keys.collateral_vault);
    assert_eq!(pool.decimals, 6);
    assert_eq!(protocol.env.balance(&keys.liquidity_vault), 0);
    assert_eq!(protocol.env.balance(&keys.collateral_vault), 0);
}

#[test]
fn only_the_admin_creates_pools() {
    let mut protocol = Protocol::new();
    let mint = protocol.env.create_mint(6);
    let mut config = usdc_config();
    let keys = protocol.pool_keys(mint, config.price_feed_id);
    config.price_account = keys.price;
    let intruder = protocol.env.funded_keypair();
    let ix = protocol.initialize_pool_ix(intruder.pubkey(), &keys, config);
    assert_error(protocol.env.send(&[ix], &[&intruder]), "Unauthorized");
}

#[test]
fn pool_creation_enforces_risk_bounds() {
    let mut protocol = Protocol::new();
    let mut ltv_above_threshold = sol_config();
    ltv_above_threshold.risk.ltv_bps = 8_000;
    let mut threshold_and_bonus_too_high = sol_config();
    threshold_and_bonus_too_high.risk.liquidation_threshold_bps = 9_500;
    threshold_and_bonus_too_high.risk.liquidation_bonus_bps = 600;
    let mut stale_prices_allowed = sol_config();
    stale_prices_allowed.risk.max_price_age_secs = 301;
    for config in [
        ltv_above_threshold,
        threshold_and_bonus_too_high,
        stale_prices_allowed,
    ] {
        assert_error(protocol.try_add_pool(9, config).1, "InvalidRiskConfig");
    }
}

#[test]
fn pool_creation_enforces_rate_model_bounds() {
    let mut protocol = Protocol::new();
    let mut flat_kink = usdc_config();
    flat_kink.rate_model.kink_bps = 10_000;
    let mut absurd_rate = usdc_config();
    absurd_rate.rate_model.slope2_bps = 10_000_000;
    let mut greedy_reserves = usdc_config();
    greedy_reserves.rate_model.reserve_factor_bps = 5_001;
    for config in [flat_kink, absurd_rate, greedy_reserves] {
        assert_error(protocol.try_add_pool(6, config).1, "InvalidRateModel");
    }
}

#[test]
fn pools_refuse_mints_with_too_many_decimals() {
    let mut protocol = Protocol::new();
    assert_error(
        protocol.try_add_pool(13, usdc_config()).1,
        "UnsupportedMintDecimals",
    );
}

#[test]
fn a_demo_oracle_market_requires_a_pinned_price_account() {
    let mut protocol = Protocol::new();
    let mint = protocol.env.create_mint(6);
    let config = usdc_config();
    let keys = protocol.pool_keys(mint, config.price_feed_id);
    assert_eq!(config.price_account, Pubkey::default());
    let ix = protocol.initialize_pool_ix(protocol.admin.pubkey(), &keys, config);
    let result = protocol.env.send(&[ix], &[&protocol.admin]);
    assert_error(result, "PriceAccountRequired");
}

#[test]
fn the_first_deposit_moves_tokens_and_mints_shares() {
    let (mut protocol, pool, alice) = pool_with_lender();
    protocol.deposit(&pool, &alice, 10_000 * USDC).unwrap();
    assert_eq!(protocol.shares(&alice), FIRST_SHARES);
    assert_eq!(protocol.env.balance(&pool.liquidity_vault), 10_000 * USDC);
    assert_eq!(protocol.env.balance(&alice.token), 10_000 * USDC);
    let state = protocol.pool(&pool);
    assert_eq!(state.cash, 10_000 * USDC);
    assert_eq!(state.total_shares, FIRST_SHARES);
}

#[test]
fn deposits_are_refused_when_empty_capped_paused_or_below_the_minimum() {
    let (mut protocol, pool, alice) = pool_with_lender();
    assert_error(protocol.deposit(&pool, &alice, 0), "ZeroAmount");
    assert_error(
        protocol.deposit_with_minimum(&pool, &alice, USDC, u128::MAX),
        "SlippageExceeded",
    );
    let mut capped = usdc_config();
    capped.risk.supply_cap = 100 * USDC;
    let small = protocol.add_pool(6, capped);
    let bob = protocol.lender(&small, 1_000 * USDC);
    assert_error(
        protocol.deposit(&small, &bob, 101 * USDC),
        "SupplyCapExceeded",
    );
    let admin = protocol.admin.insecure_clone();
    protocol.set_pause(&pool, PAUSE_DEPOSIT, &admin).unwrap();
    assert_error(protocol.deposit(&pool, &alice, USDC), "DepositPaused");
}

#[test]
fn a_donation_to_the_vault_does_not_move_the_share_price() {
    let mut protocol = Protocol::new();
    let pool = protocol.add_pool(6, usdc_config());
    let attacker = protocol.lender(&pool, 10 * USDC);
    protocol.deposit(&pool, &attacker, 1).unwrap();
    protocol.env.donate(&pool.liquidity_vault, 10_000 * USDC);

    let victim = protocol.lender(&pool, 10_000 * USDC);
    protocol.deposit(&pool, &victim, 10_000 * USDC).unwrap();
    assert_eq!(
        protocol.shares(&victim),
        10_000 * u128::from(USDC) * 1_000_000
    );
    let shares = protocol.shares(&victim);
    protocol.withdraw(&pool, &victim, shares).unwrap();
    assert_eq!(protocol.env.balance(&victim.token), 10_000 * USDC);
}

#[test]
fn withdrawing_returns_liquidity_and_burns_shares() {
    let (mut protocol, pool, alice) = pool_with_lender();
    protocol.deposit(&pool, &alice, 10_000 * USDC).unwrap();
    protocol.withdraw(&pool, &alice, FIRST_SHARES / 4).unwrap();
    assert_eq!(protocol.shares(&alice), FIRST_SHARES * 3 / 4);
    assert_eq!(protocol.env.balance(&alice.token), 12_500 * USDC);
    // Withdrawing is never paused.
    let admin = protocol.admin.insecure_clone();
    protocol.set_pause(&pool, PAUSE_ALL, &admin).unwrap();
    protocol
        .withdraw(&pool, &alice, FIRST_SHARES * 3 / 4)
        .unwrap();
    assert_eq!(protocol.env.balance(&alice.token), 20_000 * USDC);
}

#[test]
fn nobody_withdraws_more_than_their_shares_or_from_another_position() {
    let (mut protocol, pool, alice) = pool_with_lender();
    protocol.deposit(&pool, &alice, 10_000 * USDC).unwrap();
    assert_error(
        protocol.withdraw(&pool, &alice, FIRST_SHARES + 1),
        "InsufficientShares",
    );
    let mut thief = protocol.lender(&pool, 0);
    thief.position = alice.position;
    assert_error(
        protocol.withdraw(&pool, &thief, 1_000_000),
        "ConstraintSeeds",
    );
}

#[test]
fn a_lender_position_closes_only_when_empty() {
    let (mut protocol, pool, alice) = pool_with_lender();
    protocol.deposit(&pool, &alice, USDC).unwrap();
    assert_error(protocol.close_lender(&pool, &alice), "PositionNotEmpty");
    let shares = protocol.shares(&alice);
    protocol.withdraw(&pool, &alice, shares).unwrap();
    protocol.close_lender(&pool, &alice).unwrap();
    assert!(protocol
        .env
        .svm
        .get_account(&alice.position)
        .is_none_or(|account| account.data.is_empty()));
}
