#![allow(clippy::result_large_err)]

mod common;

use common::{
    assert_error,
    protocol::{sol_config, PoolKeys, Protocol},
};
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solend::state::RiskConfig;

fn setup() -> (Protocol, PoolKeys, Keypair) {
    let mut protocol = Protocol::new();
    let sol = protocol.add_pool(9, sol_config());
    let risk = protocol.risk.insecure_clone();
    (protocol, sol, risk)
}

fn update(
    protocol: &mut Protocol,
    keys: &PoolKeys,
    config: RiskConfig,
    signer: &Keypair,
) -> TransactionResult {
    protocol.update_risk(keys, config, signer)
}

fn limits(ltv_bps: u16, liquidation_threshold_bps: u16) -> RiskConfig {
    RiskConfig {
        ltv_bps,
        liquidation_threshold_bps,
        ..sol_config().risk
    }
}

#[test]
fn the_risk_authority_and_the_admin_tune_a_pool() {
    let (mut protocol, sol, risk) = setup();
    let admin = protocol.admin.insecure_clone();

    update(&mut protocol, &sol, limits(6_900, 8_000), &risk).unwrap();
    update(&mut protocol, &sol, limits(6_800, 8_000), &admin).unwrap();

    assert_eq!(protocol.pool(&sol).risk, limits(6_800, 8_000));
}

#[test]
fn strangers_cannot_tune_a_pool() {
    let (mut protocol, sol, _) = setup();
    let stranger = protocol.env.funded_keypair();

    let result = update(&mut protocol, &sol, limits(100, 8_000), &stranger);

    assert_error(result, "Unauthorized");
}

#[test]
fn bounds_apply_to_updates() {
    let (mut protocol, sol, risk) = setup();

    let result = update(&mut protocol, &sol, limits(8_000, 8_000), &risk);

    assert_error(result, "InvalidRiskConfig");
}

#[test]
fn a_threshold_cannot_drop_by_more_than_five_points() {
    let (mut protocol, sol, risk) = setup();

    let result = update(&mut protocol, &sol, limits(6_000, 7_499), &risk);

    assert_error(result, "ThresholdDecreaseTooLarge");
}

#[test]
fn two_threshold_drops_are_an_hour_apart() {
    let (mut protocol, sol, risk) = setup();
    update(&mut protocol, &sol, limits(6_700, 7_700), &risk).unwrap();

    protocol.env.set_time(1_003_599);
    let result = update(&mut protocol, &sol, limits(6_700, 7_600), &risk);
    assert_error(result, "ThresholdCooldownActive");

    protocol.env.set_time(1_003_600);
    update(&mut protocol, &sol, limits(6_700, 7_600), &risk).unwrap();
}

#[test]
fn raising_a_threshold_is_not_throttled() {
    let (mut protocol, sol, risk) = setup();
    update(&mut protocol, &sol, limits(6_700, 7_700), &risk).unwrap();

    update(&mut protocol, &sol, limits(8_000, 9_000), &risk).unwrap();

    assert_eq!(protocol.pool(&sol).risk.liquidation_threshold_bps, 9_000);
}

#[test]
fn price_filters_cannot_be_tightened_until_no_price_passes() {
    let (mut protocol, sol, risk) = setup();
    let filters = |max_price_age_secs, max_confidence_bps| RiskConfig {
        max_price_age_secs,
        max_confidence_bps,
        ..sol_config().risk
    };

    for refused in [filters(29, 200), filters(60, 49)] {
        let result = update(&mut protocol, &sol, refused, &risk);
        assert_error(result, "InvalidRiskConfig");
    }

    update(&mut protocol, &sol, filters(30, 50), &risk).unwrap();
}
