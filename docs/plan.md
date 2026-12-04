# Build plan

Each step lives on its own branch and merges into `main` once its checks pass.

| Step | Branch | Depends on | Exit criteria |
|------|--------|------------|---------------|
| Framing | `docs/phase-0-framing` | none | Decisions recorded |
| Architecture | `docs/phase-1-architecture` | framing | Accounts, instructions and contracts described |
| Workflow documents | `docs/phase-1b-workflow` | architecture | Every Mermaid diagram renders |
| Skeleton | `chore/phase-2-skeleton` | workflow | `anchor build`, fmt, clippy and an empty LiteSVM test pass |
| Interest math | `feat/phase-3-interest` | skeleton | Rate and index tests written first, then passing |
| Lending pool | `feat/phase-4-lending-pool` | interest math | Deposit, withdraw, shares and inflation tests pass |
| Collateral and oracle | `feat/phase-5-collateral-oracle` | lending pool | Every oracle rejection has a test |
| Borrowing | `feat/phase-6-borrowing` | collateral and oracle | Borrow, repay and close tests pass |
| Liquidation | `feat/phase-7-liquidation` | borrowing | Close factor, bonus, bad debt and numeric scenario tests pass |
| Risk engine | `feat/phase-8-risk-engine` | interest math | `ruff` and `pytest` pass, outputs match the schemas |
| Web app | `feat/phase-8b-web-app` | liquidation, risk engine | Lint, types, tests, build and a browser audit |
| Security review | `chore/phase-9-security` | all code | Findings fixed or documented |
| Devnet | `chore/phase-10-devnet` | security review | Deployment prepared, executed only with explicit approval |

## Checks run before every merge

```
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
anchor build
cargo test
ruff check risk-engine && ruff format --check risk-engine && pytest risk-engine
pnpm --dir app lint && pnpm --dir app typecheck && pnpm --dir app test && pnpm --dir app build
```

Python and web checks apply from the phase that introduces them.
