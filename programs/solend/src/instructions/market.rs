use anchor_lang::prelude::*;

use crate::state::{Market, MARKET_SEED};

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
