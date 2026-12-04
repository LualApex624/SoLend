use anchor_lang::prelude::*;

use crate::{
    errors::SolendError,
    events::{AdminAccepted, AdminProposed, RiskAuthorityUpdated},
    state::{Market, MARKET_SEED},
};

#[derive(Accounts)]
#[instruction(market_id: u16)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), &market_id.to_le_bytes()],
        bump
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_market(
    ctx: Context<InitializeMarket>,
    market_id: u16,
    risk_authority: Pubkey,
    oracle_program: Pubkey,
) -> Result<()> {
    require!(
        oracle_program != Pubkey::default(),
        SolendError::InvalidOracleProgram
    );
    ctx.accounts.market.set_inner(Market {
        creator: ctx.accounts.creator.key(),
        market_id,
        admin: ctx.accounts.creator.key(),
        pending_admin: Pubkey::default(),
        risk_authority,
        oracle_program,
        bump: ctx.bumps.market,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct AdminAction<'info> {
    pub admin: Signer<'info>,
    #[account(mut, constraint = market.admin == admin.key() @ SolendError::Unauthorized)]
    pub market: Account<'info, Market>,
}

pub fn propose_admin(ctx: Context<AdminAction>, new_admin: Pubkey) -> Result<()> {
    ctx.accounts.market.pending_admin = new_admin;
    emit!(AdminProposed {
        market: ctx.accounts.market.key(),
        new_admin,
    });
    Ok(())
}

pub fn set_risk_authority(ctx: Context<AdminAction>, new_risk_authority: Pubkey) -> Result<()> {
    ctx.accounts.market.risk_authority = new_risk_authority;
    emit!(RiskAuthorityUpdated {
        market: ctx.accounts.market.key(),
        risk_authority: new_risk_authority,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct AcceptAdmin<'info> {
    pub new_admin: Signer<'info>,
    // The default pubkey can never sign, so no proposal means nobody can accept.
    #[account(mut, constraint = market.pending_admin == new_admin.key() @ SolendError::Unauthorized)]
    pub market: Account<'info, Market>,
}

pub fn accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    market.admin = market.pending_admin;
    market.pending_admin = Pubkey::default();
    emit!(AdminAccepted {
        market: market.key(),
        admin: market.admin,
    });
    Ok(())
}
