//! Pool accounting. Instructions check accounts and move tokens, the numbers change here.

use anchor_lang::prelude::*;
use solend_math::{debt, interest, rate, shares, WAD};

use crate::{
    errors::{OrMathError, SolendError},
    state::{LenderPosition, RateModel, RiskConfig},
};

pub const POOL_SEED: &[u8] = b"pool";
pub const LIQUIDITY_VAULT_SEED: &[u8] = b"liquidity";
pub const COLLATERAL_VAULT_SEED: &[u8] = b"collateral";
pub const MAX_MINT_DECIMALS: u8 = 12;

pub const PAUSE_DEPOSIT: u8 = 1;
pub const PAUSE_COLLATERAL: u8 = 2;
pub const PAUSE_BORROW: u8 = 4;
/// Only new risk can be paused: repayments, withdrawals and liquidations never are.
pub const PAUSE_ALL: u8 = PAUSE_DEPOSIT | PAUSE_COLLATERAL | PAUSE_BORROW;

#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub market: Pubkey,
    pub mint: Pubkey,
    pub liquidity_vault: Pubkey,
    pub collateral_vault: Pubkey,
    pub price_feed_id: [u8; 32],
    pub price_account: Pubkey,
    pub decimals: u8,
    pub paused: u8,
    pub risk: RiskConfig,
    pub rate_model: RateModel,
    /// Tracked liquidity: donations to the vault are deliberately ignored.
    pub cash: u64,
    pub total_scaled_debt: u128,
    pub borrow_index: u128,
    pub reserves_wad: u128,
    pub total_shares: u128,
    pub total_collateral: u64,
    pub last_accrual_ts: i64,
    pub last_threshold_decrease_ts: i64,
    pub bump: u8,
}

impl Pool {
    pub fn total_borrows(&self) -> Result<u64> {
        debt::debt_amount(self.total_scaled_debt, self.borrow_index).math()
    }

    /// Reserves owed to the protocol, rounded up so lenders never count them.
    pub fn reserves(&self) -> u128 {
        self.reserves_wad.div_ceil(WAD)
    }

    /// What lenders own: liquidity plus loans minus reserves.
    pub fn total_assets(&self) -> Result<u64> {
        let gross = u128::from(self.cash) + u128::from(self.total_borrows()?);
        u64::try_from(gross.saturating_sub(self.reserves()))
            .map_err(|_| error!(SolendError::MathOverflow))
    }

    pub fn utilization(&self) -> Result<u128> {
        rate::utilization(self.cash, self.total_borrows()?).math()
    }

    pub fn borrow_rate(&self) -> Result<u128> {
        self.rate_model
            .curve()
            .borrow_rate(self.utilization()?)
            .math()
    }

    /// Brings the index up to `now`. Must run before debt, shares or reserves are used.
    pub fn accrue(&mut self, now: i64) -> Result<()> {
        let elapsed = now.saturating_sub(self.last_accrual_ts);
        if elapsed <= 0 {
            return Ok(());
        }
        let accrued = interest::accrue(
            self.borrow_index,
            self.total_scaled_debt,
            self.reserves_wad,
            self.borrow_rate()?,
            self.rate_model.reserve_factor_bps,
            elapsed.unsigned_abs(),
        )
        .math()?;
        self.borrow_index = accrued.borrow_index;
        self.reserves_wad = accrued.reserves_wad;
        self.last_accrual_ts = now;
        Ok(())
    }

    pub fn deposit(
        &mut self,
        lender: &mut LenderPosition,
        amount: u64,
        min_shares_out: u128,
    ) -> Result<u128> {
        require!(self.paused & PAUSE_DEPOSIT == 0, SolendError::DepositPaused);
        require!(amount > 0, SolendError::ZeroAmount);
        let assets = self.total_assets()?;
        require!(
            u128::from(assets) + u128::from(amount) <= u128::from(self.risk.supply_cap),
            SolendError::SupplyCapExceeded
        );
        let minted = shares::shares_for_deposit(amount, self.total_shares, assets).math()?;
        require!(minted > 0, SolendError::ZeroShares);
        require!(minted >= min_shares_out, SolendError::SlippageExceeded);

        self.cash = self
            .cash
            .checked_add(amount)
            .ok_or(SolendError::MathOverflow)?;
        self.total_shares = self
            .total_shares
            .checked_add(minted)
            .ok_or(SolendError::MathOverflow)?;
        lender.shares = lender
            .shares
            .checked_add(minted)
            .ok_or(SolendError::MathOverflow)?;
        Ok(minted)
    }

    pub fn withdraw(
        &mut self,
        lender: &mut LenderPosition,
        burned: u128,
        min_amount_out: u64,
    ) -> Result<u64> {
        require!(burned > 0, SolendError::ZeroAmount);
        require!(burned <= lender.shares, SolendError::InsufficientShares);
        let amount =
            shares::assets_for_shares(burned, self.total_shares, self.total_assets()?).math()?;
        require!(amount > 0, SolendError::ZeroAmount);
        require!(amount >= min_amount_out, SolendError::SlippageExceeded);
        require!(amount <= self.cash, SolendError::InsufficientLiquidity);

        self.cash -= amount;
        self.total_shares = self
            .total_shares
            .checked_sub(burned)
            .ok_or(SolendError::MathOverflow)?;
        lender.shares -= burned;
        Ok(amount)
    }

    pub fn take_reserves(&mut self, amount: u64) -> Result<()> {
        require!(amount > 0, SolendError::ZeroAmount);
        // Rounded down: a fraction of a base unit is never paid out.
        require!(
            u128::from(amount) <= self.reserves_wad / WAD,
            SolendError::InsufficientReserves
        );
        require!(amount <= self.cash, SolendError::InsufficientLiquidity);
        self.cash -= amount;
        self.reserves_wad -= u128::from(amount) * WAD;
        Ok(())
    }
}
