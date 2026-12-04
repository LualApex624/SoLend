# Security

SoLend is an educational project. It has **not been audited** and must not hold funds of value. It targets localnet and Solana Devnet only.

## Trust assumptions

* The program upgrade authority can change any rule.
* The market admin creates pools and sets interest rate models.
* The risk authority changes risk parameters within bounds enforced by the program.
* A market bound to `demo_oracle` trusts whoever publishes its prices.

## Web app

* The app refuses a mainnet endpoint, both in its configuration and by the genesis hash of the node.
* It never asks for a private key. The temporary localnet wallet is generated in the browser tab and lost on reload.
* Every transaction is simulated and summarized before the wallet is asked to sign. The program remains the only authority on what is allowed.
* `deployment.json` is trusted configuration: whoever serves it chooses the market and the RPC node.
* The local validator started by `pnpm localnet` listens on every network interface. It holds test tokens only.

## Reporting

Please report a vulnerability privately to the repository owner before any public disclosure. Never include private keys or seed phrases in a report.

## Secrets

No key belongs in this repository. Keypair files and environment files are ignored by Git.
