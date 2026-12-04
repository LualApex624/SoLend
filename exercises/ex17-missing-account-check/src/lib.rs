//! Exercise 17: each instruction below forgot one thing about the accounts it receives.
//! Find it, write it in place of `todo!()`, then delete the attribute below.
#![allow(unused_variables)]

/// A short stand in for a 32 byte address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Address(pub u8);

pub const LENDING_PROGRAM: Address = Address(1);
pub const TOKEN_PROGRAM: Address = Address(2);

/// An account as an instruction receives it. The caller chose which one to pass.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Account<T> {
    pub address: Address,
    /// The only program able to write these bytes.
    pub owner_program: Address,
    pub data: T,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Wallet {
    pub address: Address,
    pub has_signed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Market {
    /// The program whose prices this market trusts.
    pub oracle_program: Address,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pool {
    pub market: Address,
    pub mint: Address,
    pub liquidity_vault: Address,
    pub collateral_vault: Address,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Position {
    pub owner: Address,
    pub collateral_pool: Address,
    pub debt_pool: Address,
    pub collateral_amount: u64,
    pub debt_amount: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TokenAccount {
    pub mint: Address,
    pub authority: Address,
}

/// Named after the errors of the application.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refusal {
    MissingSignature,
    /// The account was written by another program than the expected one.
    AccountOwnedByWrongProgram,
    /// An address stored in an account differs from the account presented.
    ConstraintHasOne,
    /// The position and the pools presented do not belong together.
    PoolMismatch,
    /// A token account holds another token than the pool's.
    ConstraintTokenMint,
    Unauthorized,
}

fn require(condition: bool, refusal: Refusal) -> Result<(), Refusal> {
    if condition {
        Ok(())
    } else {
        Err(refusal)
    }
}

fn signed(wallet: &Wallet) -> Result<(), Refusal> {
    require(wallet.has_signed, Refusal::MissingSignature)
}

fn written_by<T>(account: &Account<T>, program: Address) -> Result<(), Refusal> {
    require(
        account.owner_program == program,
        Refusal::AccountOwnedByWrongProgram,
    )
}

fn holds(account: &Account<TokenAccount>, mint: Address) -> Result<(), Refusal> {
    written_by(account, TOKEN_PROGRAM)?;
    require(account.data.mint == mint, Refusal::ConstraintTokenMint)
}

// Repay: anyone may pay part of a debt. Tokens move from the payer to the vault,
// and the debt of the position shrinks.

#[derive(Debug, Clone, Copy)]
pub struct RepayAccounts {
    pub payer: Wallet,
    pub debt_pool: Account<Pool>,
    pub position: Account<Position>,
    pub liquidity_vault: Account<TokenAccount>,
    pub payer_token: Account<TokenAccount>,
}

pub fn check_repay(accounts: &RepayAccounts) -> Result<(), Refusal> {
    let pool = &accounts.debt_pool;
    signed(&accounts.payer)?;
    written_by(pool, LENDING_PROGRAM)?;
    written_by(&accounts.position, LENDING_PROGRAM)?;
    require(
        accounts.position.data.debt_pool == pool.address,
        Refusal::PoolMismatch,
    )?;
    holds(&accounts.liquidity_vault, pool.data.mint)?;
    holds(&accounts.payer_token, pool.data.mint)?;
    forgotten_in_repay(accounts)
}

fn forgotten_in_repay(accounts: &RepayAccounts) -> Result<(), Refusal> {
    todo!()
}

// Borrow: the owner of a position takes tokens from the vault of the debt pool.
// Both prices are read from the oracle program that the market names.

#[derive(Debug, Clone, Copy)]
pub struct BorrowAccounts {
    pub owner: Wallet,
    pub market: Account<Market>,
    pub collateral_pool: Account<Pool>,
    pub debt_pool: Account<Pool>,
    pub position: Account<Position>,
    pub liquidity_vault: Account<TokenAccount>,
    pub owner_token: Account<TokenAccount>,
}

pub fn check_borrow(accounts: &BorrowAccounts) -> Result<(), Refusal> {
    let debt_pool = &accounts.debt_pool;
    let position = &accounts.position;
    signed(&accounts.owner)?;
    written_by(&accounts.market, LENDING_PROGRAM)?;
    written_by(&accounts.collateral_pool, LENDING_PROGRAM)?;
    written_by(debt_pool, LENDING_PROGRAM)?;
    written_by(position, LENDING_PROGRAM)?;
    require(
        position.data.owner == accounts.owner.address,
        Refusal::Unauthorized,
    )?;
    require(
        position.data.collateral_pool == accounts.collateral_pool.address
            && position.data.debt_pool == debt_pool.address,
        Refusal::PoolMismatch,
    )?;
    require(
        debt_pool.data.liquidity_vault == accounts.liquidity_vault.address,
        Refusal::ConstraintHasOne,
    )?;
    holds(&accounts.liquidity_vault, debt_pool.data.mint)?;
    holds(&accounts.owner_token, debt_pool.data.mint)?;
    forgotten_in_borrow(accounts)
}

fn forgotten_in_borrow(accounts: &BorrowAccounts) -> Result<(), Refusal> {
    todo!()
}

// Withdraw collateral: the owner takes back part of what the position records as locked.

#[derive(Debug, Clone, Copy)]
pub struct WithdrawCollateralAccounts {
    pub owner: Wallet,
    pub market: Account<Market>,
    pub collateral_pool: Account<Pool>,
    pub debt_pool: Account<Pool>,
    pub position: Account<Position>,
    pub collateral_vault: Account<TokenAccount>,
    pub owner_token: Account<TokenAccount>,
}

pub fn check_withdraw_collateral(accounts: &WithdrawCollateralAccounts) -> Result<(), Refusal> {
    let pool = &accounts.collateral_pool;
    let position = &accounts.position;
    signed(&accounts.owner)?;
    written_by(&accounts.market, LENDING_PROGRAM)?;
    written_by(pool, LENDING_PROGRAM)?;
    written_by(&accounts.debt_pool, LENDING_PROGRAM)?;
    require(
        pool.data.market == accounts.market.address
            && accounts.debt_pool.data.market == accounts.market.address,
        Refusal::ConstraintHasOne,
    )?;
    require(
        position.data.owner == accounts.owner.address,
        Refusal::Unauthorized,
    )?;
    require(
        position.data.collateral_pool == pool.address
            && position.data.debt_pool == accounts.debt_pool.address,
        Refusal::PoolMismatch,
    )?;
    require(
        pool.data.collateral_vault == accounts.collateral_vault.address,
        Refusal::ConstraintHasOne,
    )?;
    holds(&accounts.collateral_vault, pool.data.mint)?;
    holds(&accounts.owner_token, pool.data.mint)?;
    forgotten_in_withdraw_collateral(accounts)
}

fn forgotten_in_withdraw_collateral(accounts: &WithdrawCollateralAccounts) -> Result<(), Refusal> {
    todo!()
}

// Liquidate: anyone repays the debt of an unhealthy position and takes collateral.
// The debt of the position is valued with the price and the token of the debt pool.

#[derive(Debug, Clone, Copy)]
pub struct LiquidateAccounts {
    pub liquidator: Wallet,
    pub market: Account<Market>,
    pub collateral_pool: Account<Pool>,
    pub debt_pool: Account<Pool>,
    pub position: Account<Position>,
    pub collateral_vault: Account<TokenAccount>,
    pub liquidity_vault: Account<TokenAccount>,
    pub liquidator_debt_token: Account<TokenAccount>,
    pub liquidator_collateral_token: Account<TokenAccount>,
}

pub fn check_liquidate(accounts: &LiquidateAccounts) -> Result<(), Refusal> {
    let collateral_pool = &accounts.collateral_pool;
    let debt_pool = &accounts.debt_pool;
    signed(&accounts.liquidator)?;
    written_by(&accounts.market, LENDING_PROGRAM)?;
    written_by(collateral_pool, LENDING_PROGRAM)?;
    written_by(debt_pool, LENDING_PROGRAM)?;
    written_by(&accounts.position, LENDING_PROGRAM)?;
    require(
        collateral_pool.data.market == accounts.market.address
            && debt_pool.data.market == accounts.market.address,
        Refusal::ConstraintHasOne,
    )?;
    require(
        accounts.position.data.collateral_pool == collateral_pool.address,
        Refusal::PoolMismatch,
    )?;
    require(
        collateral_pool.data.collateral_vault == accounts.collateral_vault.address
            && debt_pool.data.liquidity_vault == accounts.liquidity_vault.address,
        Refusal::ConstraintHasOne,
    )?;
    holds(&accounts.collateral_vault, collateral_pool.data.mint)?;
    holds(&accounts.liquidity_vault, debt_pool.data.mint)?;
    holds(&accounts.liquidator_debt_token, debt_pool.data.mint)?;
    holds(
        &accounts.liquidator_collateral_token,
        collateral_pool.data.mint,
    )?;
    forgotten_in_liquidate(accounts)
}

fn forgotten_in_liquidate(accounts: &LiquidateAccounts) -> Result<(), Refusal> {
    todo!()
}
