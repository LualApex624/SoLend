# SoLend

A quantitative lending and borrowing protocol on Solana, built to be read and learned from.

> **Educational project. Not audited. Localnet and Devnet only.** Do not deposit anything of value.

## What it does

* Lenders deposit one token into a pool and earn interest through pool shares.
* Borrowers lock a collateral token and borrow another one, within a loan to value limit.
* Interest follows a kinked utilization curve.
* Prices come from a Pyth shaped oracle account, checked for ownership, freshness and confidence.
* Anyone can liquidate an unhealthy position for a bonus. Losses that collateral cannot cover are recognized at once.
* A Python engine measures price risk off chain and proposes parameters that a person reviews and signs.
* A web app shows pools, health factors, liquidatable positions and risk figures, and simulates every transaction before a wallet signs it.
* Operator commands create a demo market, publish its prices, apply reviewed parameters and pause pools. They are a dry run unless told otherwise.

## Architecture

```mermaid
flowchart LR
    app["Web app"] --> solend["solend program"]
    solend --> token["SPL Token program"]
    oracle["Pyth receiver or demo_oracle"] -. prices .-> solend
    solend -. exports .-> risk["Python risk engine"]
    risk -. reviewed proposal .-> authority["Risk authority"]
    authority --> cli["Operator commands"] --> solend
```

Accounts, instructions and module seams are described in [`docs/architecture.md`](docs/architecture.md). Decisions and their alternatives are in [`docs/adr/`](docs/adr/README.md).

## Requirements

| Tool | Version |
|------|---------|
| Rust | 1.97.1, from `rust-toolchain.toml` |
| Solana CLI | 4.1.2 |
| Anchor CLI | 1.2.2 |
| Python | 3.13 |
| Node.js and pnpm | 22 or later, 10 or later |

`Anchor.toml` pins the Solana CLI version: running `anchor` inside this repository switches the active Solana release to it.

## Build and test

```bash
NO_DNA=1 anchor build
cargo test
```

Risk engine, on synthetic data (details in [`risk-engine/README.md`](risk-engine/README.md)):

```bash
python3 -m venv .venv && .venv/bin/pip install -r risk-engine/requirements.txt
```

```bash
.venv/bin/pytest -q risk-engine
```

Web app on a local validator (details in [`app/README.md`](app/README.md)):

```bash
pnpm --dir app install --frozen-lockfile && pnpm --dir app localnet
```

```bash
pnpm --dir app dev
```

All checks required before a merge:

```bash
./scripts/check.sh
```

Dependency advisories and test coverage have their own scripts, which need `cargo-audit` 0.23.0, `cargo-llvm-cov` 0.9.3 and [`risk-engine/requirements-checks.txt`](risk-engine/requirements-checks.txt):

```bash
./scripts/audit.sh
```

```bash
./scripts/coverage.sh
```

Program tests run in process with LiteSVM. Browser tests (`pnpm --dir app e2e`) use a throwaway validator on this machine. No transaction is sent to a public network.

## Devnet

[`docs/devnet.md`](docs/devnet.md) is the runbook: checks, deployment, demo market, price upkeep, parameter updates, pause and roll back. Both programs and a demo market were deployed to Devnet on 2026-12-05, and a browser extension wallet has supplied, borrowed, repaid and liquidated there. The prices of that market stay fresh only while its operator keeps republishing them.

## Learn

* [`workflow/`](workflow/README.md): the whole protocol explained without code (French).
* [`docs/guides/`](docs/guides/): one guide per build phase (French).
* [`exercises/`](exercises/): rewrite key parts yourself, with tests and hints (French).
* [`docs/ROADMAP.md`](docs/ROADMAP.md): progress.

## Security

See [`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE). The software comes with no warranty, and the programs are not audited.
