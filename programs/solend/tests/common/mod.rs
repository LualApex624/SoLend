//! Shared LiteSVM harness. Transactions run in process and never reach a network.
// LiteSVM error values are large, boxing them would only add noise in tests.
#![allow(dead_code, clippy::result_large_err)]

use anchor_lang::{
    prelude::Pubkey, solana_program::instruction::Instruction, AccountDeserialize, InstructionData,
    ToAccountMetas,
};
use litesvm::{types::TransactionResult, LiteSVM};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const DEPLOY_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy");

pub mod borrower;
pub mod liquidator;
pub mod oracle;
pub mod protocol;

pub struct Env {
    pub svm: LiteSVM,
}

impl Env {
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        for (id, name) in [(solend::ID, "solend"), (demo_oracle::ID, "demo_oracle")] {
            svm.add_program_from_file(id, format!("{DEPLOY_DIR}/{name}.so"))
                .expect("run `anchor build` before the tests");
        }
        Self { svm }
    }

    pub fn funded_keypair(&mut self) -> Keypair {
        let keypair = Keypair::new();
        self.svm
            .airdrop(&keypair.pubkey(), 100_000_000_000)
            .unwrap();
        keypair
    }

    /// Sends one transaction, the first signer pays the fee.
    pub fn send(
        &mut self,
        instructions: &[Instruction],
        signers: &[&Keypair],
    ) -> TransactionResult {
        self.svm.expire_blockhash();
        let message = Message::new(instructions, Some(&signers[0].pubkey()));
        let tx = Transaction::new(signers, message, self.svm.latest_blockhash());
        self.svm.send_transaction(tx)
    }

    pub fn account<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let account = self.svm.get_account(address).expect("account exists");
        T::try_deserialize(&mut account.data.as_slice()).expect("account decodes")
    }
}

pub fn instruction(
    program_id: Pubkey,
    accounts: impl ToAccountMetas,
    data: impl InstructionData,
) -> Instruction {
    Instruction {
        program_id,
        accounts: accounts.to_account_metas(None),
        data: data.data(),
    }
}

/// Asserts that a transaction failed with the named Anchor error.
pub fn assert_error(result: TransactionResult, name: &str) {
    let failure = result.expect_err(&format!("expected {name}, transaction succeeded"));
    let needle = format!("Error Code: {name}.");
    assert!(
        failure.meta.logs.iter().any(|log| log.contains(&needle)),
        "expected {name}, got {:?}\n{}",
        failure.err,
        failure.meta.logs.join("\n")
    );
}

pub fn market_address(creator: &Pubkey, market_id: u16) -> Pubkey {
    Pubkey::find_program_address(
        &[
            solend::state::MARKET_SEED,
            creator.as_ref(),
            &market_id.to_le_bytes(),
        ],
        &solend::ID,
    )
    .0
}
