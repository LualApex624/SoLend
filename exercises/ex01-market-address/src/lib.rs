//! Exercise 01: derive the address of a SoLend market. See README.md.
// Remove this line once the function is written.
#![allow(unused_variables)]

use solana_pubkey::Pubkey;

/// Program id declared by the `solend` program.
pub const SOLEND_ID: Pubkey =
    Pubkey::from_str_const("2iGjHE4R6AQgN86vrEeiYaHJqTfCrWe3W77CnmJPVtcz");

/// Returns the program derived address of a market and its canonical bump.
///
/// One creator may own several markets, told apart by `market_id`.
pub fn market_address(program_id: &Pubkey, creator: &Pubkey, market_id: u16) -> (Pubkey, u8) {
    todo!()
}
