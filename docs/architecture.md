# SoLend architecture

Reference for accounts, addresses, instructions and module seams. Reasons behind each choice live in [`docs/adr/`](adr/README.md).

## Overview

```mermaid
flowchart LR
    user["Wallet (lender, borrower, liquidator)"]
    ops["Admin and risk authority"]
    cli["Operator commands"]
    app["Web app"]
    solend["solend program"]
    token["SPL Token program"]
    oracle["Pyth receiver or demo_oracle"]
    risk["Python risk engine"]

    user --> app --> solend
    ops --> cli --> solend
    solend --> token
    oracle -. price accounts .-> solend
    cli -. exports .-> risk
    risk -. proposal file, reviewed and signed by a person .-> ops
    risk -. risk report .-> app
```

## Repository layout

| Path | Content |
|------|---------|
| `crates/solend-math` | Pure fixed point finance: rates, interest index, shares, health, liquidation quote |
| `programs/solend` | Anchor program: accounts, checks, token transfers, events |
| `programs/demo-oracle` | Minimal program that writes Pyth shaped price accounts for localnet and Devnet demos |
| `risk-engine` | Python indicators, stress tests and parameter proposals |
| `app` | Web interface and the operator commands (`pnpm ops`) |
| `contracts` | JSON Schemas shared by the risk engine, the web app and the apply script |
| `workflow`, `docs`, `exercises` | Documentation and learning material |

## Accounts

| Account | Seeds | Main fields |
|---------|-------|-------------|
| `Market` | `"market"`, creator, market_id (u16 LE) | admin, pending_admin, risk_authority, oracle_program |
| `Pool` | `"pool"`, market, mint | decimals, vaults, price_feed_id, price_account, risk, rate_model, paused, cash, total_scaled_debt, borrow_index, reserves_wad, total_shares, total_collateral, last_accrual_ts, last_threshold_decrease_ts |
| Liquidity vault | `"liquidity"`, pool | SPL token account owned by the pool |
| Collateral vault | `"collateral"`, pool | SPL token account owned by the pool |
| `LenderPosition` | `"lender"`, pool, owner | shares |
| `BorrowPosition` | `"borrow"`, collateral_pool, debt_pool, owner | market, collateral_amount, scaled_debt, agreed_min_borrow |
| Demo price | `"price"`, authority, feed_id | `PriceUpdateV2` layout, owned by `demo_oracle` |

`RiskConfig`: ltv_bps, liquidation_threshold_bps, liquidation_bonus_bps, supply_cap, collateral_cap, borrow_cap, min_borrow, max_price_age_secs (30 to 300), max_confidence_bps (50 to 500).

`RateModel`: base_rate_bps, slope1_bps, slope2_bps, kink_bps, reserve_factor_bps.

## Instructions

| Instruction | Signer | Accrues | Needs prices | Effect |
|-------------|--------|---------|--------------|--------|
| `initialize_market` | creator | no | no | Creates a market and fixes its oracle program, which cannot be the default key |
| `propose_admin` | admin | no | no | Records the next admin |
| `accept_admin` | pending admin | no | no | Completes the admin transfer |
| `set_risk_authority` | admin | no | no | Replaces the risk authority |
| `initialize_pool` | admin | no | no | Creates a pool and its two vaults |
| `update_risk_config` | admin or risk authority | no | no | Replaces risk parameters within bounds |
| `update_rate_model` | admin | yes | no | Replaces the interest rate model |
| `set_pause` | admin or risk authority | no | no | Pauses new deposits, collateral or borrows |
| `collect_reserves` | admin | yes | no | Transfers accrued reserves |
| `accrue_interest` | anyone | yes | no | Brings the borrow index up to date |
| `open_lender_position` | owner | no | no | Creates a `LenderPosition` |
| `deposit(amount, min_shares_out)` | owner | yes | no | Adds liquidity, mints shares |
| `withdraw(shares, min_amount_out)` | owner | yes | no | Burns shares, returns liquidity |
| `close_lender_position` | owner | no | no | Closes an empty position |
| `open_borrow_position` | owner | no | no | Creates a `BorrowPosition` for a pool pair |
| `deposit_collateral(amount)` | owner | no | no | Locks collateral |
| `withdraw_collateral(amount)` | owner | if debt | if debt | Releases collateral within LTV |
| `borrow(amount)` | owner | yes | yes | Lends liquidity within LTV |
| `repay(amount)` | any payer | yes | no | Reduces debt, `u64::MAX` repays all |
| `close_borrow_position` | owner | no | no | Closes a position with no debt and no collateral |
| `liquidate(max_repay, min_collateral_out)` | liquidator | yes | yes | Repays an unhealthy debt for collateral plus bonus |

The two pools of a `BorrowPosition` must belong to the same `Market`.

`demo_oracle` has two instructions: `create_price(feed_id, price, confidence, exponent)` and `set_price(feed_id, price, confidence, exponent)`, both signed by the authority named in the address seeds.

## Invariants

1. The liquidity vault holds at least `pool.cash`. The collateral vault holds at least `pool.total_collateral`.
2. Donations to a vault never change a share price.
3. The sum of `scaled_debt` over positions of a debt pool equals `pool.total_scaled_debt`.
4. The sum of `shares` over lender positions equals `pool.total_shares`.
5. `borrow_index` never decreases.
6. After `borrow` or `withdraw_collateral`, debt value is at most collateral value times LTV, using conservative prices.
7. A position with health factor of at least 1 cannot be liquidated.
8. Repayment, withdrawal and liquidation are never paused.
9. A position is never held to a larger minimum debt than the pool asked for at its last borrow.

## Module seams

`solend-math` knows nothing about accounts. It takes numbers and returns numbers or a `MathError`. The program owns every account check and every transfer.

| Module | Interface | Hides |
|--------|-----------|-------|
| `solend_math::fixed` | `mul_div(a, b, d, Rounding)` | 256 bit intermediates |
| `solend_math::rate` | utilization, borrow rate, supply rate | Kink formula |
| `solend_math::interest` | `accrue` | Index update and reserve share |
| `solend_math::shares` | assets to shares and back | Virtual offset and rounding direction |
| `solend_math::debt` | scaled debt and current debt | Debt precision |
| `solend_math::health` | values, health factor, borrow limit | Decimals and price scaling |
| `solend_math::liquidation` | one `quote` function | Close factor, caps, dust and bad debt |
| `program::oracle` | `load_asset(account, oracle_program, pool, now) -> Asset` | Every oracle check |
| `program::solvency` | `require_within_borrow_limit(...)` | The loan to value rule shared by borrowing and collateral withdrawal |

## External contracts

| Boundary | Authoritative artifact | Consumers |
|----------|------------------------|-----------|
| Program to clients | Anchor IDL generated by `anchor build` | Web app (Codama client), scripts |
| Risk engine to web app | [`contracts/risk-report.schema.json`](../contracts/risk-report.schema.json) | Web app |
| `pnpm ops export` to risk engine | [`contracts/positions-snapshot.schema.json`](../contracts/positions-snapshot.schema.json) | Risk engine |
| Risk engine to risk authority | [`contracts/risk-proposal.schema.json`](../contracts/risk-proposal.schema.json) | `solend_risk apply` |
| Pool parameters: `pnpm ops export`, then the apply command | [`contracts/pool-config.schema.json`](../contracts/pool-config.schema.json) | `solend_risk apply`, `pnpm ops risk-update`, risk authority |
