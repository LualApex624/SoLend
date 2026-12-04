//! Demo oracle: lets one authority publish prices in the Pyth account layout.
//! It is meant for tests and demos. Never point a market holding value at it.
use anchor_lang::prelude::*;

declare_id!("38CVrSmnQGWNV9fgQAuc1yGLrtj6yQFFaWPWYGRRBTVk");

#[program]
pub mod demo_oracle {}
