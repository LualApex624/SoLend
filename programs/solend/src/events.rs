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

#[event]
pub struct RiskConfigUpdated {
    pub pool: Pubkey,
    pub ltv_bps: u16,
    pub liquidation_threshold_bps: u16,
    pub liquidation_bonus_bps: u16,
}

#[event]
pub struct CollateralDeposited {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub amount: u64,
}

#[event]
pub struct CollateralWithdrawn {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Borrowed {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Repaid {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub payer: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Liquidated {
    pub debt_pool: Pubkey,
    pub position: Pubkey,
    pub liquidator: Pubkey,
    pub repaid: u64,
    pub seized: u64,
}

#[event]
pub struct BadDebtRealized {
    pub pool: Pubkey,
    pub position: Pubkey,
    pub amount: u64,
    /// Part covered by protocol reserves, with 18 extra decimals.
    pub from_reserves_wad: u128,
}
