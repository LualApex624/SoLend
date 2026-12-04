use anchor_lang::prelude::*;

#[event]
pub struct AdminProposed {
    pub market: Pubkey,
    pub new_admin: Pubkey,
}

#[event]
pub struct AdminAccepted {
    pub market: Pubkey,
    pub admin: Pubkey,
}

#[event]
pub struct RiskAuthorityUpdated {
    pub market: Pubkey,
    pub risk_authority: Pubkey,
}

#[event]
pub struct PoolInitialized {
    pub market: Pubkey,
    pub pool: Pubkey,
    pub mint: Pubkey,
}

#[event]
pub struct RateModelUpdated {
    pub pool: Pubkey,
}

#[event]
pub struct PauseUpdated {
    pub pool: Pubkey,
    pub flags: u8,
}

#[event]
pub struct ReservesCollected {
    pub pool: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Deposited {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub shares: u128,
}

#[event]
pub struct Withdrawn {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub shares: u128,
}
