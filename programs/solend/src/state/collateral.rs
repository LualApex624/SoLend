//! Collateral accounting. It is held apart and never lent, so no interest applies.

use anchor_lang::prelude::*;

use crate::{
    errors::SolendError,
    state::{BorrowPosition, Pool, PAUSE_COLLATERAL},
};

impl Pool {
    pub fn lock_collateral(&mut self, position: &mut BorrowPosition, amount: u64) -> Result<()> {
        require!(
            self.paused & PAUSE_COLLATERAL == 0,
            SolendError::CollateralPaused
        );
        require!(amount > 0, SolendError::ZeroAmount);
        require!(self.risk.is_collateral(), SolendError::NotACollateral);
        let total = self
            .total_collateral
            .checked_add(amount)
            .ok_or(SolendError::MathOverflow)?;
        require!(
            total <= self.risk.collateral_cap,
            SolendError::CollateralCapExceeded
        );
        self.total_collateral = total;
        position.collateral_amount = position
            .collateral_amount
            .checked_add(amount)
            .ok_or(SolendError::MathOverflow)?;
        Ok(())
    }

    /// Does not look at the debt: the caller must check what remains.
    pub fn release_collateral(&mut self, position: &mut BorrowPosition, amount: u64) -> Result<()> {
        require!(amount > 0, SolendError::ZeroAmount);
        require!(
            amount <= position.collateral_amount,
            SolendError::InsufficientCollateral
        );
        position.collateral_amount -= amount;
        self.total_collateral = self
            .total_collateral
            .checked_sub(amount)
            .ok_or(SolendError::MathOverflow)?;
        Ok(())
    }
}
