//! The rule every action that adds risk must satisfy.

use anchor_lang::prelude::*;
use solend_math::{debt, health};

use crate::{
    errors::{OrMathError, SolendError},
    oracle::load_asset,
    state::{BorrowPosition, Market, Pool},
};

/// Requires the debt to stay within the loan to value of the collateral.
/// The debt pool must have accrued interest up to `now`.
pub(crate) fn require_within_borrow_limit(
    market: &Market,
    position: &BorrowPosition,
    collateral_pool: &Pool,
    debt_pool: &Pool,
    collateral_price: &AccountInfo,
    debt_price: &AccountInfo,
    now: i64,
) -> Result<()> {
    let oracle = &market.oracle_program;
    let collateral = load_asset(collateral_price, oracle, collateral_pool, now)?;
    let borrowed = load_asset(debt_price, oracle, debt_pool, now)?;
    let owed = debt::debt_amount(position.scaled_debt, debt_pool.borrow_index).math()?;
    let limit = health::borrow_limit(
        position.collateral_amount,
        &collateral,
        collateral_pool.risk.ltv_bps,
        &borrowed,
    )
    .math()?;
    require!(owed <= limit, SolendError::ExceedsBorrowLimit);
    Ok(())
}
