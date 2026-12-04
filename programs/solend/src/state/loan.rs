//! Loan accounting. Interest must already be accrued when these run.

use anchor_lang::prelude::*;
use solend_math::debt;

use crate::{
    errors::{OrMathError, SolendError},
    state::{BorrowPosition, Pool, PAUSE_BORROW},
};

impl Pool {
    /// Does not look at the collateral: the caller must check the limit.
    pub fn borrow(&mut self, position: &mut BorrowPosition, amount: u64) -> Result<()> {
        require!(amount > 0, SolendError::ZeroAmount);
        require!(self.paused & PAUSE_BORROW == 0, SolendError::BorrowPaused);
        require!(amount <= self.cash, SolendError::InsufficientLiquidity);

        let added = debt::scaled_debt(amount, self.borrow_index).math()?;
        self.total_scaled_debt = self
            .total_scaled_debt
            .checked_add(added)
            .ok_or(SolendError::MathOverflow)?;
        require!(
            self.total_borrows()? <= self.risk.borrow_cap,
            SolendError::BorrowCapExceeded
        );
        position.scaled_debt = position
            .scaled_debt
            .checked_add(added)
            .ok_or(SolendError::MathOverflow)?;
        let owed = debt::debt_amount(position.scaled_debt, self.borrow_index).math()?;
        require!(owed >= self.risk.min_borrow, SolendError::BorrowTooSmall);
        self.cash -= amount;
        Ok(())
    }

    /// Returns what the payer owes for this repayment, never more than the debt.
    pub fn repay(&mut self, position: &mut BorrowPosition, offered: u64) -> Result<u64> {
        require!(offered > 0, SolendError::ZeroAmount);
        require!(position.scaled_debt > 0, SolendError::NoDebt);
        let payment = debt::repayment(position.scaled_debt, offered, self.borrow_index).math()?;
        let remaining = position.scaled_debt - payment.scaled_reduction;
        if remaining > 0 {
            let owed = debt::debt_amount(remaining, self.borrow_index).math()?;
            require!(owed >= self.risk.min_borrow, SolendError::DustDebtRemaining);
        }
        position.scaled_debt = remaining;
        self.total_scaled_debt = self
            .total_scaled_debt
            .checked_sub(payment.scaled_reduction)
            .ok_or(SolendError::MathOverflow)?;
        self.cash = self
            .cash
            .checked_add(payment.amount)
            .ok_or(SolendError::MathOverflow)?;
        Ok(payment.amount)
    }
}
