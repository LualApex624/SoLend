# Changelog

All notable changes to this project are listed here. Versions are Git tags.

## Unreleased

### Added

* Architecture decisions, glossary and a French walkthrough of the protocol.
* Anchor workspace with the `solend` and `demo_oracle` programs and an in process test harness.
* Market creation, admin transfer and risk authority.
* Interest rate curve, borrow index and lender shares in `solend-math`.
* Lending pools: creation within bounds, deposit, withdraw, pause, rate model updates and reserve collection.
* Borrow positions with isolated collateral, a checked price oracle, throttled risk parameter updates and demo price publishing.
* Borrowing within the loan to value, and repayment by any wallet at any time.
* Liquidation with a close factor, a bonus and immediate write off of bad debt.
* Python risk engine: synthetic or CSV prices, volatility, drawdown, correlations, stress tests, parameter proposals, charts and an apply command that signs nothing.
* Web app for localnet and Devnet: markets, borrowing, liquidations and risk views, transaction simulation and review before signing, a local demo market and browser tests.
* Tests that try look alike vaults, other markets, foreign token programs and skipped interest.
* Operator commands (`pnpm ops`): create the demo market, publish prices, give test tokens, export the chain for the risk engine, apply reviewed parameters and pause. Dry run by default.
* Devnet runbook in `docs/devnet.md`.
* First Devnet deployment of both programs and of a demo market (2026-12-05).
* `scripts/audit.sh` and `scripts/coverage.sh`: dependency advisories and test coverage.
* Tests of the operator command line, and a browser journey for the minimum a position agreed to.

### Security

* A partial liquidation can no longer leave a crumb of collateral that hides bad debt (new error `DustCollateralRemaining`).
* Raising `min_borrow` no longer reaches open debts: a position records the minimum at its last borrow (`agreed_min_borrow`, a change of account layout).
* The web app offers the largest liquidation the program accepts when asking for everything would leave a crumb.
* Price filters have floors (30 seconds, 50 bps), so they cannot be tightened until liquidations stop.
* The web app checks that the node serves the cluster its deployment file names, and its build carries a content security policy.
* The web app keeps the signature of a transaction whose outcome is unknown, and judges partial repayments on the current debt.
* The risk engine warns when a lower threshold reaches open positions, dates the change in its output, and refuses weekly series, repeated columns and oversized numbers.

### Fixed

* Operator commands and sent transactions wait out the rate limit of a public RPC node (HTTP 429) instead of stopping halfway.
