use anchor_lang::prelude::*;
use solend_math::{liquidation::QuoteError, MathError};

#[error_code]
pub enum SolendError {
    #[msg("The signer is not allowed to perform this action")]
    Unauthorized,
    #[msg("Arithmetic overflow or division by zero")]
    MathOverflow,
    #[msg("The amount must be greater than zero")]
    ZeroAmount,
    #[msg("This deposit is too small to mint a share")]
    ZeroShares,
    #[msg("Risk parameters are outside the allowed bounds")]
    InvalidRiskConfig,
    #[msg("The interest rate model is outside the allowed bounds")]
    InvalidRateModel,
    #[msg("Unknown pause flag")]
    InvalidPauseFlags,
    #[msg("Mints with more than 12 decimals are not supported")]
    UnsupportedMintDecimals,
    #[msg("This oracle program requires a pinned price account")]
    PriceAccountRequired,
    #[msg("Deposits are paused for this pool")]
    DepositPaused,
    #[msg("The pool supply cap would be exceeded")]
    SupplyCapExceeded,
    #[msg("The result is below the requested minimum")]
    SlippageExceeded,
    #[msg("The position does not hold that many shares")]
    InsufficientShares,
    #[msg("The pool does not have enough available liquidity")]
    InsufficientLiquidity,
    #[msg("The pool does not have that much in reserves")]
    InsufficientReserves,
    #[msg("The position still holds funds or debt")]
    PositionNotEmpty,
    #[msg("A market needs an oracle program")]
    InvalidOracleProgram,
    #[msg("The collateral and debt pools must be different")]
    SamePool,
    #[msg("The pools belong to different markets")]
    PoolMismatch,
    #[msg("New collateral is paused for this pool")]
    CollateralPaused,
    #[msg("This asset cannot be used as collateral")]
    NotACollateral,
    #[msg("The pool collateral cap would be exceeded")]
    CollateralCapExceeded,
    #[msg("The position does not hold that much collateral")]
    InsufficientCollateral,
    #[msg("The debt would exceed what the collateral allows")]
    ExceedsBorrowLimit,
    #[msg("This position has debt, both price accounts are required")]
    MissingOracleAccounts,
    #[msg("The price account is not one this pool trusts")]
    InvalidOracleAccount,
    #[msg("The price update is not fully verified")]
    PriceNotVerified,
    #[msg("The price update belongs to another feed")]
    PriceFeedMismatch,
    #[msg("The price is too old")]
    StalePrice,
    #[msg("The price is not usable")]
    InvalidPrice,
    #[msg("The price is too uncertain")]
    ConfidenceTooWide,
    #[msg("Borrowing is paused for this pool")]
    BorrowPaused,
    #[msg("The pool borrow cap would be exceeded")]
    BorrowCapExceeded,
    #[msg("The debt would be below the pool minimum")]
    BorrowTooSmall,
    #[msg("The position has no debt")]
    NoDebt,
    #[msg("The remaining debt would be below the pool minimum")]
    DustDebtRemaining,
    #[msg("A healthy position cannot be liquidated")]
    PositionHealthy,
    #[msg("This repayment would seize nothing")]
    NothingToLiquidate,
    #[msg("A liquidation threshold can only drop by 5 points at a time")]
    ThresholdDecreaseTooLarge,
    #[msg("The liquidation threshold was lowered less than an hour ago")]
    ThresholdCooldownActive,
    #[msg("This repayment would leave a crumb of collateral under an unpayable debt")]
    DustCollateralRemaining,
}

/// Turns a math failure into the program error.
pub(crate) trait OrMathError<T> {
    fn math(self) -> Result<T>;
}

impl<T> OrMathError<T> for core::result::Result<T, MathError> {
    fn math(self) -> Result<T> {
        self.map_err(|_| error!(SolendError::MathOverflow))
    }
}

/// Turns a refused liquidation quote into the program error.
pub(crate) fn quote_error(error: QuoteError) -> Error {
    match error {
        QuoteError::PositionHealthy => error!(SolendError::PositionHealthy),
        QuoteError::NothingToLiquidate => error!(SolendError::NothingToLiquidate),
        QuoteError::DustDebtRemaining => error!(SolendError::DustDebtRemaining),
        QuoteError::DustCollateralRemaining => error!(SolendError::DustCollateralRemaining),
        QuoteError::Math(_) => error!(SolendError::MathOverflow),
    }
}
