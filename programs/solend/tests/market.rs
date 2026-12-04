#![allow(clippy::result_large_err)]

mod common;

use anchor_lang::{prelude::Pubkey, system_program};
use common::{instruction, market_address, Env};
use solana_signer::Signer;

#[test]
fn creator_becomes_admin_of_a_new_market() {
    let mut env = Env::new();
    let creator = env.funded_keypair();
    let risk_authority = Pubkey::new_unique();
    let market = market_address(&creator.pubkey(), 7);

    let ix = instruction(
        solend::ID,
        solend::accounts::InitializeMarket {
            creator: creator.pubkey(),
            market,
            system_program: system_program::ID,
        },
        solend::instruction::InitializeMarket {
            market_id: 7,
            risk_authority,
            oracle_program: demo_oracle::ID,
        },
    );
    env.send(&[ix], &[&creator]).unwrap();

    let state: solend::state::Market = env.account(&market);
    assert_eq!(state.admin, creator.pubkey());
    assert_eq!(state.risk_authority, risk_authority);
    assert_eq!(state.oracle_program, demo_oracle::ID);
    assert_eq!(state.pending_admin, Pubkey::default());
}
