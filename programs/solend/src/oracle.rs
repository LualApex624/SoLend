//! The only way a price enters the program. Any failed rule refuses it.

use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};
use solend_math::{
    health::{Asset, Price},
    BPS,
};

use crate::{errors::SolendError, state::Pool};

const MIN_EXPONENT: i32 = -18;
const MAX_EXPONENT: i32 = 12;

/// Reads the price of a pool token from a Pyth shaped account.
pub(crate) fn load_asset(
    account: &AccountInfo,
    oracle_program: &Pubkey,
    pool: &Pool,
    now: i64,
) -> Result<Asset> {
    // The owner is checked by hand: the trusted oracle program differs per market.
    require_keys_eq!(
        *account.owner,
        *oracle_program,
        SolendError::InvalidOracleAccount
    );
    require!(
        pool.price_account == Pubkey::default() || pool.price_account == account.key(),
        SolendError::InvalidOracleAccount
    );
    let data = account.try_borrow_data()?;
    let update = PriceUpdateV2::try_deserialize(&mut &data[..])
        .map_err(|_| error!(SolendError::InvalidOracleAccount))?;
    require!(
        update.verification_level == VerificationLevel::Full,
        SolendError::PriceNotVerified
    );

    let message = update.price_message;
    require!(
        message.feed_id == pool.price_feed_id,
        SolendError::PriceFeedMismatch
    );
    require!(
        message
            .publish_time
            .saturating_add(i64::from(pool.risk.max_price_age_secs))
            >= now,
        SolendError::StalePrice
    );
    require!(
        message.price > 0 && (MIN_EXPONENT..=MAX_EXPONENT).contains(&message.exponent),
        SolendError::InvalidPrice
    );
    let price = message.price.unsigned_abs();
    require!(
        u128::from(message.conf) * BPS
            <= u128::from(price) * u128::from(pool.risk.max_confidence_bps),
        SolendError::ConfidenceTooWide
    );

    Ok(Asset {
        price: Price::from_oracle(price, message.conf, message.exponent)
            .map_err(|_| error!(SolendError::InvalidPrice))?,
        decimals: pool.decimals,
    })
}
