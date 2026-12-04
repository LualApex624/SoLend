#![allow(clippy::result_large_err)]

mod common;

use anchor_lang::prelude::Pubkey;
use common::{assert_error, instruction, protocol::*};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solend::state::{PAUSE_ALL, PAUSE_BORROW};

fn propose(
    protocol: &mut Protocol,
    signer: &Keypair,
    next: Pubkey,
) -> litesvm::types::TransactionResult {
    let ix = instruction(
        solend::ID,
        solend::accounts::AdminAction {
            admin: signer.pubkey(),
            market: protocol.market,
        },
        solend::instruction::ProposeAdmin { new_admin: next },
    );
    protocol.env.send(&[ix], &[signer])
}

fn accept(protocol: &mut Protocol, signer: &Keypair) -> litesvm::types::TransactionResult {
    let ix = instruction(
        solend::ID,
        solend::accounts::AcceptAdmin {
            new_admin: signer.pubkey(),
            market: protocol.market,
        },
        solend::instruction::AcceptAdmin {},
    );
    protocol.env.send(&[ix], &[signer])
}

fn market(protocol: &Protocol) -> solend::state::Market {
    protocol.env.account(&protocol.market)
}

#[test]
fn creator_becomes_admin_of_a_new_market() {
    let protocol = Protocol::new();
    let state = market(&protocol);
    assert_eq!(state.admin, protocol.admin.pubkey());
    assert_eq!(state.risk_authority, protocol.risk.pubkey());
    assert_eq!(state.oracle_program, demo_oracle::ID);
    assert_eq!(state.pending_admin, Pubkey::default());
}

#[test]
fn a_market_needs_an_oracle_program() {
    let mut protocol = Protocol::new();
    let creator = protocol.env.funded_keypair();
    let ix = instruction(
        solend::ID,
        solend::accounts::InitializeMarket {
            creator: creator.pubkey(),
            market: common::market_address(&creator.pubkey(), 0),
            system_program: anchor_lang::system_program::ID,
        },
        solend::instruction::InitializeMarket {
            market_id: 0,
            risk_authority: creator.pubkey(),
            oracle_program: Pubkey::default(),
        },
    );

    assert_error(
        protocol.env.send(&[ix], &[&creator]),
        "InvalidOracleProgram",
    );
}

#[test]
fn admin_rights_move_only_after_acceptance() {
    let mut protocol = Protocol::new();
    let old = protocol.admin.insecure_clone();
    let next = protocol.env.funded_keypair();
    let intruder = protocol.env.funded_keypair();
    assert_error(
        propose(&mut protocol, &intruder, intruder.pubkey()),
        "Unauthorized",
    );

    propose(&mut protocol, &old, next.pubkey()).unwrap();
    assert_eq!(market(&protocol).admin, old.pubkey());
    assert_error(accept(&mut protocol, &intruder), "Unauthorized");

    accept(&mut protocol, &next).unwrap();
    assert_eq!(market(&protocol).admin, next.pubkey());
    assert_eq!(market(&protocol).pending_admin, Pubkey::default());
    assert_error(propose(&mut protocol, &old, old.pubkey()), "Unauthorized");
}

#[test]
fn only_the_admin_replaces_the_risk_authority() {
    let mut protocol = Protocol::new();
    let replacement = Pubkey::new_unique();
    let risk = protocol.risk.insecure_clone();
    let admin = protocol.admin.insecure_clone();
    for (signer, allowed) in [(&risk, false), (&admin, true)] {
        let ix = instruction(
            solend::ID,
            solend::accounts::AdminAction {
                admin: signer.pubkey(),
                market: protocol.market,
            },
            solend::instruction::SetRiskAuthority {
                new_risk_authority: replacement,
            },
        );
        let result = protocol.env.send(&[ix], &[signer]);
        if allowed {
            result.unwrap();
        } else {
            assert_error(result, "Unauthorized");
        }
    }
    assert_eq!(market(&protocol).risk_authority, replacement);
}

#[test]
fn admin_and_risk_authority_can_pause_new_risk() {
    let mut protocol = Protocol::new();
    let pool = protocol.add_pool(6, usdc_config());
    let risk = protocol.risk.insecure_clone();
    let intruder = protocol.env.funded_keypair();
    protocol.set_pause(&pool, PAUSE_BORROW, &risk).unwrap();
    assert_eq!(protocol.pool(&pool).paused, PAUSE_BORROW);
    assert_error(protocol.set_pause(&pool, 0, &intruder), "Unauthorized");
    assert_error(
        protocol.set_pause(&pool, PAUSE_ALL + 1, &risk),
        "InvalidPauseFlags",
    );
}

#[test]
fn only_the_admin_changes_the_rate_model_within_bounds() {
    let mut protocol = Protocol::new();
    let pool = protocol.add_pool(6, usdc_config());
    let admin = protocol.admin.insecure_clone();
    let risk = protocol.risk.insecure_clone();
    let mut model = walkthrough_rate_model();
    model.base_rate_bps = 300;
    assert_error(
        protocol.update_rate_model(&pool, model, &risk),
        "Unauthorized",
    );
    protocol.env.set_time(2_000_000);
    protocol.update_rate_model(&pool, model, &admin).unwrap();
    let state = protocol.pool(&pool);
    assert_eq!(state.rate_model.base_rate_bps, 300);
    // Interest was accrued with the old model before switching.
    assert_eq!(state.last_accrual_ts, 2_000_000);
    assert!(state.borrow_index > solend_math::WAD);
    model.kink_bps = 0;
    assert_error(
        protocol.update_rate_model(&pool, model, &admin),
        "InvalidRateModel",
    );
}

#[test]
fn reserves_cannot_be_collected_before_they_exist() {
    let mut protocol = Protocol::new();
    let pool = protocol.add_pool(6, usdc_config());
    let admin = protocol.admin.insecure_clone();
    let destination = protocol
        .env
        .create_token_account(pool.mint, admin.pubkey(), 0);
    assert_error(
        protocol.collect_reserves(&pool, destination, 1, &admin),
        "InsufficientReserves",
    );
}
