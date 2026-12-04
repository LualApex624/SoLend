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
