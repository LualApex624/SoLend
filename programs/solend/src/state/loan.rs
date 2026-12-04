//! Loan accounting. Interest must already be accrued when these run.

use anchor_lang::prelude::*;
use solend_math::{
    debt::{self, Repayment},
    WAD,
};

use crate::{
    errors::{OrMathError, SolendError},
    state::{BorrowPosition, Pool, PAUSE_BORROW},
};

#[derive(Debug, Clone, Copy)]
pub struct WriteOff {
    pub amount: u64,
    /// Part covered by protocol reserves, with 18 extra decimals.
    pub from_reserves_wad: u128,
}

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
        position.agreed_min_borrow = self.risk.min_borrow;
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
            let before = debt::debt_amount(position.scaled_debt, self.borrow_index).math()?;
            let after = debt::debt_amount(remaining, self.borrow_index).math()?;
            let minimum = position.minimum_debt(self.risk.min_borrow);
            // A debt already under it, after the pool lowered then raised it, may shrink.
            require!(
                after >= minimum || before < minimum,
                SolendError::DustDebtRemaining
            );
        }
        self.book_payment(position, payment)?;
        Ok(payment.amount)
    }

    /// Takes the repayment of a liquidation. Its quote has already ruled on dust.
    pub fn collect_liquidation(
        &mut self,
        position: &mut BorrowPosition,
        amount: u64,
    ) -> Result<()> {
        let payment = debt::repayment(position.scaled_debt, amount, self.borrow_index).math()?;
        require!(payment.amount == amount, SolendError::MathOverflow);
        self.book_payment(position, payment)
    }

    /// Erases a debt nothing secures. Reserves pay first, lenders absorb the rest.
    pub fn write_off(&mut self, position: &mut BorrowPosition) -> Result<WriteOff> {
        let amount = debt::debt_amount(position.scaled_debt, self.borrow_index).math()?;
        self.total_scaled_debt = self
            .total_scaled_debt
            .checked_sub(position.scaled_debt)
            .ok_or(SolendError::MathOverflow)?;
        position.scaled_debt = 0;
        let absorbed = self.reserves_wad.min(u128::from(amount) * WAD);
        self.reserves_wad -= absorbed;
        Ok(WriteOff {
            amount,
            from_reserves_wad: absorbed,
        })
    }

    fn book_payment(&mut self, position: &mut BorrowPosition, payment: Repayment) -> Result<()> {
        position.scaled_debt = position
            .scaled_debt
            .checked_sub(payment.scaled_reduction)
            .ok_or(SolendError::MathOverflow)?;
        self.total_scaled_debt = self
            .total_scaled_debt
            .checked_sub(payment.scaled_reduction)
            .ok_or(SolendError::MathOverflow)?;
        self.cash = self
            .cash
            .checked_add(payment.amount)
            .ok_or(SolendError::MathOverflow)?;
        Ok(())
    }
}
