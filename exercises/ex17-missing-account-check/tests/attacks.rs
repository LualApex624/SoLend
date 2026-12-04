//! Each section starts from an honest request, then alters it the way an attacker would.

use ex17_missing_account_check::{
    check_borrow, check_liquidate, check_repay, check_withdraw_collateral, Account, Address,
    BorrowAccounts, LiquidateAccounts, Market, Pool, Position, Refusal, RepayAccounts,
    TokenAccount, Wallet, WithdrawCollateralAccounts, LENDING_PROGRAM, TOKEN_PROGRAM,
};

const BOB: Address = Address(10);
const CAROL: Address = Address(11);
const MALLORY: Address = Address(12);
const MARKET: Address = Address(20);
const OTHER_MARKET: Address = Address(21);
const SOL_POOL: Address = Address(30);
const USDC_POOL: Address = Address(31);
const EURO_POOL: Address = Address(32);
const SOL_MINT: Address = Address(40);
const USDC_MINT: Address = Address(41);
const EURO_MINT: Address = Address(42);
const ORACLE: Address = Address(50);
const MALLORY_PROGRAM: Address = Address(51);

fn wallet(address: Address) -> Wallet {
    Wallet {
        address,
        has_signed: true,
    }
}

fn market(address: Address, oracle_program: Address) -> Account<Market> {
    Account {
        address,
        owner_program: LENDING_PROGRAM,
        data: Market { oracle_program },
    }
}

fn pool(address: Address, mint: Address) -> Account<Pool> {
    Account {
        address,
        owner_program: LENDING_PROGRAM,
        data: Pool {
            market: MARKET,
            mint,
            liquidity_vault: Address(address.0 + 100),
            collateral_vault: Address(address.0 + 150),
        },
    }
}

fn tokens(address: Address, mint: Address, authority: Address) -> Account<TokenAccount> {
    Account {
        address,
        owner_program: TOKEN_PROGRAM,
        data: TokenAccount { mint, authority },
    }
}

fn liquidity_vault(pool: &Account<Pool>) -> Account<TokenAccount> {
    tokens(pool.data.liquidity_vault, pool.data.mint, pool.address)
}

fn collateral_vault(pool: &Account<Pool>) -> Account<TokenAccount> {
    tokens(pool.data.collateral_vault, pool.data.mint, pool.address)
}

/// Bob locked SOL and owes USDC.
fn bobs_position() -> Account<Position> {
    Account {
        address: Address(60),
        owner_program: LENDING_PROGRAM,
        data: Position {
            owner: BOB,
            collateral_pool: SOL_POOL,
            debt_pool: USDC_POOL,
            collateral_amount: 100_000_000_000,
            debt_amount: 8_000_000_000,
        },
    }
}

fn repayment() -> RepayAccounts {
    let usdc = pool(USDC_POOL, USDC_MINT);
    RepayAccounts {
        payer: wallet(BOB),
        debt_pool: usdc,
        position: bobs_position(),
        liquidity_vault: liquidity_vault(&usdc),
        payer_token: tokens(Address(70), USDC_MINT, BOB),
    }
}

fn borrowing() -> BorrowAccounts {
    let usdc = pool(USDC_POOL, USDC_MINT);
    BorrowAccounts {
        owner: wallet(BOB),
        market: market(MARKET, ORACLE),
        collateral_pool: pool(SOL_POOL, SOL_MINT),
        debt_pool: usdc,
        position: bobs_position(),
        liquidity_vault: liquidity_vault(&usdc),
        owner_token: tokens(Address(70), USDC_MINT, BOB),
    }
}

fn withdrawal() -> WithdrawCollateralAccounts {
    let sol = pool(SOL_POOL, SOL_MINT);
    WithdrawCollateralAccounts {
        owner: wallet(BOB),
        market: market(MARKET, ORACLE),
        collateral_pool: sol,
        debt_pool: pool(USDC_POOL, USDC_MINT),
        position: bobs_position(),
        collateral_vault: collateral_vault(&sol),
        owner_token: tokens(Address(71), SOL_MINT, BOB),
    }
}

fn liquidation() -> LiquidateAccounts {
    let sol = pool(SOL_POOL, SOL_MINT);
    let usdc = pool(USDC_POOL, USDC_MINT);
    LiquidateAccounts {
        liquidator: wallet(CAROL),
        market: market(MARKET, ORACLE),
        collateral_pool: sol,
        debt_pool: usdc,
        position: bobs_position(),
        collateral_vault: collateral_vault(&sol),
        liquidity_vault: liquidity_vault(&usdc),
        liquidator_debt_token: tokens(Address(72), USDC_MINT, CAROL),
        liquidator_collateral_token: tokens(Address(73), SOL_MINT, CAROL),
    }
}

// Repay

#[test]
fn an_honest_repayment_is_accepted() {
    assert_eq!(check_repay(&repayment()), Ok(()));
}

#[test]
fn anyone_may_repay_the_debt_of_another() {
    let mut request = repayment();
    request.payer = wallet(CAROL);
    request.payer_token = tokens(Address(72), USDC_MINT, CAROL);

    assert_eq!(check_repay(&request), Ok(()));
}

#[test]
fn paying_into_a_look_alike_vault_is_refused() {
    let mut request = repayment();
    // Right mint, right token program, but the money stays with Bob.
    request.liquidity_vault = tokens(Address(90), USDC_MINT, BOB);

    assert_eq!(check_repay(&request), Err(Refusal::ConstraintHasOne));
}

#[test]
fn the_collateral_vault_cannot_stand_in_for_the_liquidity_vault() {
    let mut request = repayment();
    request.liquidity_vault = collateral_vault(&request.debt_pool);

    assert_eq!(check_repay(&request), Err(Refusal::ConstraintHasOne));
}

#[test]
fn an_unsigned_repayment_is_refused() {
    let mut request = repayment();
    request.payer.has_signed = false;

    assert_eq!(check_repay(&request), Err(Refusal::MissingSignature));
}

// Borrow

#[test]
fn an_honest_borrow_is_accepted() {
    assert_eq!(check_borrow(&borrowing()), Ok(()));
}

#[test]
fn a_market_with_the_attackers_oracle_cannot_stand_in() {
    let mut request = borrowing();
    request.market = market(OTHER_MARKET, MALLORY_PROGRAM);

    assert_eq!(check_borrow(&request), Err(Refusal::ConstraintHasOne));
}

#[test]
fn a_collateral_pool_of_another_market_is_refused() {
    let mut request = borrowing();
    request.collateral_pool.data.market = OTHER_MARKET;

    assert_eq!(check_borrow(&request), Err(Refusal::ConstraintHasOne));
}

#[test]
fn a_debt_pool_of_another_market_is_refused() {
    let mut request = borrowing();
    request.debt_pool.data.market = OTHER_MARKET;

    assert_eq!(check_borrow(&request), Err(Refusal::ConstraintHasOne));
}

#[test]
fn the_borrowed_tokens_may_go_to_any_account_of_the_right_token() {
    let mut request = borrowing();
    request.owner_token = tokens(Address(91), USDC_MINT, CAROL);

    assert_eq!(check_borrow(&request), Ok(()));
}

#[test]
fn nobody_borrows_on_the_position_of_another() {
    let mut request = borrowing();
    request.owner = wallet(MALLORY);

    assert_eq!(check_borrow(&request), Err(Refusal::Unauthorized));
}

// Withdraw collateral

#[test]
fn an_honest_withdrawal_is_accepted() {
    assert_eq!(check_withdraw_collateral(&withdrawal()), Ok(()));
}

#[test]
fn a_position_written_by_another_program_is_refused() {
    let mut request = withdrawal();
    // Mallory's own program wrote a position that claims a thousand SOL.
    request.owner = wallet(MALLORY);
    request.position.address = Address(92);
    request.position.owner_program = MALLORY_PROGRAM;
    request.position.data.owner = MALLORY;
    request.position.data.collateral_amount = 1_000_000_000_000;
    request.position.data.debt_amount = 0;

    assert_eq!(
        check_withdraw_collateral(&request),
        Err(Refusal::AccountOwnedByWrongProgram)
    );
}

#[test]
fn a_look_alike_collateral_vault_is_refused() {
    let mut request = withdrawal();
    request.collateral_vault = tokens(Address(93), SOL_MINT, BOB);

    assert_eq!(
        check_withdraw_collateral(&request),
        Err(Refusal::ConstraintHasOne)
    );
}

// Liquidate

#[test]
fn an_honest_liquidation_is_accepted() {
    assert_eq!(check_liquidate(&liquidation()), Ok(()));
}

#[test]
fn the_borrower_may_liquidate_their_own_position() {
    let mut request = liquidation();
    request.liquidator = wallet(BOB);

    assert_eq!(check_liquidate(&request), Ok(()));
}

#[test]
fn a_debt_cannot_be_read_as_the_debt_of_another_pool() {
    let mut request = liquidation();
    // A real pool of the same market, with its real vault, but not the one Bob borrowed from.
    let euro = pool(EURO_POOL, EURO_MINT);
    request.debt_pool = euro;
    request.liquidity_vault = liquidity_vault(&euro);
    request.liquidator_debt_token = tokens(Address(94), EURO_MINT, CAROL);

    assert_eq!(check_liquidate(&request), Err(Refusal::PoolMismatch));
}

#[test]
fn a_position_with_another_collateral_is_refused() {
    let mut request = liquidation();
    request.position.data.collateral_pool = EURO_POOL;

    assert_eq!(check_liquidate(&request), Err(Refusal::PoolMismatch));
}

#[test]
fn a_liquidator_cannot_receive_collateral_in_another_token() {
    let mut request = liquidation();
    request.liquidator_collateral_token = tokens(Address(73), USDC_MINT, CAROL);

    assert_eq!(check_liquidate(&request), Err(Refusal::ConstraintTokenMint));
}
