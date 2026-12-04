use anchor_lang::prelude::*;

#[error_code]
pub enum SolendError {
    #[msg("The signer is not allowed to perform this action")]
    Unauthorized,
}
