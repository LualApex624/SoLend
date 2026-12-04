use anchor_lang::prelude::*;
use solend_math::MathError;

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
