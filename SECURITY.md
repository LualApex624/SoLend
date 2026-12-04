# Security

SoLend is an educational project. It has **not been audited** and must not hold funds of value. It targets localnet and Solana Devnet only.

## Trust assumptions

* The program upgrade authority can change any rule.
* The market admin creates pools and sets interest rate models.
* The risk authority changes risk parameters within bounds enforced by the program.
* A market bound to `demo_oracle` trusts whoever publishes its prices.

## Reporting

Please report a vulnerability privately to the repository owner before any public disclosure. Never include private keys or seed phrases in a report.

## Secrets

No key belongs in this repository. Keypair files and environment files are ignored by Git.
