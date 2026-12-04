//! Pool parameters and the bounds the program enforces on them.

use anchor_lang::prelude::*;
use solend_math::{rate::RateCurve, BPS};

use crate::errors::SolendError;

pub const MAX_LTV_BPS: u16 = 9_000;
pub const MAX_LIQUIDATION_THRESHOLD_BPS: u16 = 9_500;
pub const MAX_LIQUIDATION_BONUS_BPS: u16 = 2_000;
pub const MAX_PRICE_AGE_SECS: u32 = 300;
pub const MAX_CONFIDENCE_BPS: u16 = 500;
pub const MIN_KINK_BPS: u16 = 100;
pub const MAX_KINK_BPS: u16 = 9_900;
pub const MAX_BASE_RATE_BPS: u32 = 10_000;
pub const MAX_SLOPE1_BPS: u32 = 30_000;
/// Highest borrow rate a model may reach at full utilization: 1000% a year.
pub const MAX_BORROW_RATE_BPS: u128 = 100_000;
pub const MAX_RESERVE_FACTOR_BPS: u16 = 5_000;

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub struct RiskConfig {
    pub ltv_bps: u16,
    pub liquidation_threshold_bps: u16,
    pub liquidation_bonus_bps: u16,
    pub supply_cap: u64,
    pub collateral_cap: u64,
    pub borrow_cap: u64,
    pub min_borrow: u64,
    pub max_price_age_secs: u32,
    pub max_confidence_bps: u16,
}

impl RiskConfig {
    pub fn validate(&self) -> Result<()> {
        let ltv = self.ltv_bps;
        let threshold = self.liquidation_threshold_bps;
        let not_collateral = ltv == 0 && threshold == 0;
        require!(
            ltv <= MAX_LTV_BPS
                && threshold <= MAX_LIQUIDATION_THRESHOLD_BPS
                && (not_collateral || ltv < threshold)
                && self.liquidation_bonus_bps <= MAX_LIQUIDATION_BONUS_BPS,
            SolendError::InvalidRiskConfig
        );
        // Keeps a liquidation near the threshold able to improve the health factor.
        let seized_weight = u128::from(threshold) * (BPS + u128::from(self.liquidation_bonus_bps));
        require!(seized_weight < BPS * BPS, SolendError::InvalidRiskConfig);
        require!(
            (1..=MAX_PRICE_AGE_SECS).contains(&self.max_price_age_secs)
                && (1..=MAX_CONFIDENCE_BPS).contains(&self.max_confidence_bps),
            SolendError::InvalidRiskConfig
        );
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub struct RateModel {
    pub base_rate_bps: u32,
    pub slope1_bps: u32,
    pub slope2_bps: u32,
    pub kink_bps: u16,
    pub reserve_factor_bps: u16,
}

impl RateModel {
    pub fn validate(&self) -> Result<()> {
        require!(
            (MIN_KINK_BPS..=MAX_KINK_BPS).contains(&self.kink_bps)
                && self.base_rate_bps <= MAX_BASE_RATE_BPS
                && self.slope1_bps <= MAX_SLOPE1_BPS
                && self.reserve_factor_bps <= MAX_RESERVE_FACTOR_BPS,
            SolendError::InvalidRateModel
        );
        let kink = u128::from(self.kink_bps);
        let max_rate = u128::from(self.base_rate_bps)
            + (kink * u128::from(self.slope1_bps) + (BPS - kink) * u128::from(self.slope2_bps))
                / BPS;
        require!(
            max_rate <= MAX_BORROW_RATE_BPS,
            SolendError::InvalidRateModel
        );
        Ok(())
    }

    pub fn curve(&self) -> RateCurve {
        RateCurve::from_bps(
            self.base_rate_bps,
            self.slope1_bps,
            self.slope2_bps,
            self.kink_bps,
        )
    }
}

/// Everything the admin chooses when creating a pool.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct PoolConfig {
    pub price_feed_id: [u8; 32],
    /// Default pubkey accepts any verified Pyth update for the feed.
    pub price_account: Pubkey,
    pub risk: RiskConfig,
    pub rate_model: RateModel,
}
