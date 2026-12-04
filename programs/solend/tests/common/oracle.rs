//! Prices published through `demo_oracle`, or forged to look almost right.

use anchor_lang::{prelude::Pubkey, system_program, AccountSerialize};
use litesvm::types::TransactionResult;
use pyth_solana_receiver_sdk::price_update::{PriceFeedMessage, PriceUpdateV2, VerificationLevel};
use solana_keypair::Keypair;
use solana_signer::Signer;

use super::{
    instruction,
    protocol::{PoolKeys, Protocol},
    Env,
};

/// A quote in the Pyth scale used by every test: eight decimals.
#[derive(Clone, Copy)]
pub struct Quote {
    pub price: i64,
    pub confidence: u64,
    pub exponent: i32,
}

/// A dollar price with a confidence of 0.1%.
pub fn dollars(amount: u64) -> Quote {
    Quote {
        price: amount as i64 * 100_000_000,
        confidence: amount * 100_000,
        exponent: -8,
    }
}

impl Protocol {
    /// Creates or refreshes the demo price of a pool, dated at the current clock.
    pub fn publish(&mut self, keys: &PoolKeys, quote: Quote) {
        let ix = if self.env.svm.get_account(&keys.price).is_none() {
            instruction(
                demo_oracle::ID,
                demo_oracle::accounts::CreatePrice {
                    authority: self.oracle.pubkey(),
                    price: keys.price,
                    system_program: system_program::ID,
                },
                demo_oracle::instruction::CreatePrice {
                    feed_id: keys.feed_id,
                    price: quote.price,
                    confidence: quote.confidence,
                    exponent: quote.exponent,
                },
            )
        } else {
            self.set_price_ix(self.oracle.pubkey(), keys, quote)
        };
        let oracle = self.oracle.insecure_clone();
        self.env.send(&[ix], &[&oracle]).unwrap();
    }

    pub fn try_set_price(
        &mut self,
        authority: &Keypair,
        keys: &PoolKeys,
        quote: Quote,
    ) -> TransactionResult {
        let ix = self.set_price_ix(authority.pubkey(), keys, quote);
        self.env.send(&[ix], &[authority])
    }

    fn set_price_ix(
        &self,
        authority: Pubkey,
        keys: &PoolKeys,
        quote: Quote,
    ) -> anchor_lang::solana_program::instruction::Instruction {
        instruction(
            demo_oracle::ID,
            demo_oracle::accounts::SetPrice {
                authority,
                price: keys.price,
            },
            demo_oracle::instruction::SetPrice {
                feed_id: keys.feed_id,
                price: quote.price,
                confidence: quote.confidence,
                exponent: quote.exponent,
            },
        )
    }
}

/// A fully verified update, ready to be altered one field at a time.
pub fn price_update(feed_id: [u8; 32], quote: Quote, publish_time: i64) -> PriceUpdateV2 {
    PriceUpdateV2 {
        write_authority: Pubkey::new_unique(),
        verification_level: VerificationLevel::Full,
        price_message: PriceFeedMessage {
            feed_id,
            price: quote.price,
            conf: quote.confidence,
            exponent: quote.exponent,
            publish_time,
            prev_publish_time: publish_time,
            ema_price: quote.price,
            ema_conf: quote.confidence,
        },
        posted_slot: 0,
    }
}

pub fn encode(update: &PriceUpdateV2) -> Vec<u8> {
    let mut data = Vec::new();
    update.try_serialize(&mut data).unwrap();
    data
}

impl Env {
    /// Writes arbitrary bytes at an address, as no honest program would let us.
    pub fn forge(&mut self, address: Pubkey, owner: Pubkey, data: Vec<u8>) {
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm
            .set_account(
                address,
                solana_account::Account {
                    lamports,
                    data,
                    owner,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }
}
