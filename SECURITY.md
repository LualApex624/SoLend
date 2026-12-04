# Security

SoLend is an educational project. It has **not been audited** and must not hold funds of value. It targets localnet and Solana Devnet only.

## What has been checked

The author reviewed the programs, the web app, the risk engine and the build for known Solana pitfalls, and added a test for each defect found and for the main account substitutions. This is **not an independent audit**. Dependency advisories were checked for the web app packages only (`pnpm audit`), not for the Rust or Python ones.

## Trust assumptions

* The program upgrade authority can change any rule.
* The market admin creates pools and sets interest rate models.
* The risk authority changes risk parameters within bounds enforced by the program. Inside those bounds it can still raise a liquidation bonus at once and lower a threshold by 5 points per hour. Raising `min_borrow` reaches new borrowing only.
* The authority of a token mint, and its freeze authority if it has one, can affect the pools holding that token.
* A market bound to `demo_oracle` trusts whoever publishes its prices.

## Web app

* The app refuses a mainnet endpoint in its configuration. It then reads the genesis hash of the node: mainnet is always refused, a `devnet` deployment must be Devnet, and a `localnet` one may not be a public network.
* The build carries a content security policy that only runs its own scripts. A `meta` tag cannot forbid framing: whoever hosts the app must also send the `Content-Security-Policy: frame-ancestors 'none'` header.
* It never asks for a private key. The temporary localnet wallet is generated in the browser tab and lost on reload.
* Every transaction is simulated and summarized before the wallet is asked to sign. The program remains the only authority on what is allowed.
* `deployment.json` is trusted configuration: whoever serves it chooses the market and the RPC node.
* The local validator started by `pnpm localnet` listens on every network interface. It holds test tokens only.

## Operator commands

* They read a keypair file only when asked to, and sign only after a successful simulation and a person typing the name of the cluster in a terminal.
* The keypair file of the deploy wallet controls the programs, the market, the demo prices and the test mints. Use a wallet made for Devnet only.

## Known limits

* A user may choose the most favourable price among the updates still fresh enough, unless the pool pins its price account.
* The close factor applies to each call, so several calls can liquidate more than half.
* With a threshold close to its maximum, a partial liquidation can lower a health factor.
* Accrual may be triggered by anyone at any moment, which changes how often interest compounds.
* A debt shrunk while a pool had lowered its minimum, then caught under it when raised again, may end with a very small amount of collateral behind it.
* Under the close factor, a liquidation asking for the maximum can be refused so that no crumb of collateral stays. A smaller offer passes. The web app computes it, other liquidators must size their own.

## Reporting

Please report a vulnerability privately to the repository owner before any public disclosure. Never include private keys or seed phrases in a report.

## Secrets

No key belongs in this repository. Keypair files and environment files are ignored by Git.
