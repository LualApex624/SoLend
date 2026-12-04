//! Demo oracle: lets one authority publish prices in the Pyth account layout.
//! It is meant for tests and demos. Never point a market holding value at it.
use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::{PriceFeedMessage, PriceUpdateV2, VerificationLevel};

declare_id!("38CVrSmnQGWNV9fgQAuc1yGLrtj6yQFFaWPWYGRRBTVk");

pub const PRICE_SEED: &[u8] = b"price";

#[program]
pub mod demo_oracle {
    use super::*;

    /// Creates a price account that only this authority will be able to rewrite.
    pub fn create_price(
        ctx: Context<CreatePrice>,
        feed_id: [u8; 32],
        price: i64,
        confidence: u64,
        exponent: i32,
    ) -> Result<()> {
        write(
            &ctx.accounts.price,
            ctx.accounts.authority.key(),
            feed_id,
            (price, confidence, exponent),
        )
    }

    /// Replaces the quote and dates it at the current clock.
    pub fn set_price(
        ctx: Context<SetPrice>,
        feed_id: [u8; 32],
        price: i64,
        confidence: u64,
        exponent: i32,
    ) -> Result<()> {
        write(
            &ctx.accounts.price,
            ctx.accounts.authority.key(),
            feed_id,
            (price, confidence, exponent),
        )
    }
}

#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct CreatePrice<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: created here and only ever written by this program.
    #[account(
        init,
        payer = authority,
        space = PriceUpdateV2::LEN,
        owner = crate::ID,
        seeds = [PRICE_SEED, authority.key().as_ref(), &feed_id],
        bump
    )]
    pub price: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct SetPrice<'info> {
    pub authority: Signer<'info>,
    /// CHECK: the seeds tie the account to the signing authority.
    #[account(
        mut,
        owner = crate::ID,
        seeds = [PRICE_SEED, authority.key().as_ref(), &feed_id],
        bump
    )]
    pub price: UncheckedAccount<'info>,
}

/// No validation on purpose: demos and tests need to publish bad prices too.
fn write(
    account: &UncheckedAccount,
    authority: Pubkey,
    feed_id: [u8; 32],
    (price, conf, exponent): (i64, u64, i32),
) -> Result<()> {
    let clock = Clock::get()?;
    let update = PriceUpdateV2 {
        write_authority: authority,
        verification_level: VerificationLevel::Full,
        price_message: PriceFeedMessage {
            feed_id,
            price,
            conf,
            exponent,
            publish_time: clock.unix_timestamp,
            prev_publish_time: clock.unix_timestamp,
            ema_price: price,
            ema_conf: conf,
        },
        posted_slot: clock.slot,
    };
    update.try_serialize(&mut &mut account.try_borrow_mut_data()?[..])
}
