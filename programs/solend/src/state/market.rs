use anchor_lang::prelude::*;

pub const MARKET_SEED: &[u8] = b"market";

#[account]
#[derive(InitSpace)]
pub struct Market {
    /// Kept for address derivation, it grants no rights once the admin moves.
    pub creator: Pubkey,
    pub market_id: u16,
    pub admin: Pubkey,
    /// Default pubkey when no transfer is in progress.
    pub pending_admin: Pubkey,
    pub risk_authority: Pubkey,
    pub oracle_program: Pubkey,
    pub bump: u8,
}

impl Market {
    pub fn is_admin_or_risk(&self, key: &Pubkey) -> bool {
        self.admin == *key || self.risk_authority == *key
    }
}
