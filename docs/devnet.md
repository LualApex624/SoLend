# Devnet runbook

How to put SoLend on Solana Devnet, run its demo market, and stop it.

> **Educational project. Not audited.** Devnet only: its tokens are worth nothing. Never follow these steps against mainnet. The operator commands and the app refuse a mainnet node.

**Status:** both programs and a demo market (`EjVxtN4mMA47HUzcRLSX7aGg7RFtLJg8tqFbZYkCv63M`) were deployed to Devnet on 2026-12-05. On Devnet, market creation, price upkeep, the export and test tokens have run. From a browser extension wallet, a supply, a partial withdrawal, a collateral deposit, a borrow, a full repayment and the collateral withdrawal succeeded, and a second account of that wallet liquidated half of a position after `prices --set` lowered the collateral price. Parameter updates, pause and program upgrade have not run there: they are tested or rehearsed on a local validator only.

All commands run from the repository root. Every command that signs names its keypair and its network, so your global Solana CLI configuration stays as it is.

## What you are trusting

The wallet that creates the market is its admin and risk authority. It is also the upgrade authority of both programs, the authority of the demo oracle prices and the mint authority of the test tokens. Whoever holds that file can replace the programs, set any price and mint any amount. Use a wallet created for this purpose, holding Devnet SOL only.

## Checklist before deploying

- [ ] The working tree is clean and on the commit you mean to deploy.
- [ ] `./scripts/check.sh` passes.
- [ ] `pnpm --dir app e2e` passes.
- [ ] The program keypairs match the declared addresses, and a copy is kept outside the repository.
- [ ] The deploy wallet holds at least 3 SOL on Devnet.
- [ ] You have read the known limits in [`SECURITY.md`](../SECURITY.md).

## 1. Tools and wallet

Versions are listed in the [README](../README.md#requirements).

Create a wallet outside the repository. The command writes the file without printing its recovery phrase:

```bash
solana-keygen new --no-bip39-passphrase --silent --outfile ~/.config/solana/solend-devnet.json
```

```bash
solana address --keypair ~/.config/solana/solend-devnet.json
```

Ask <https://faucet.solana.com> to send Devnet SOL to that address. Amounts measured on 2026-12-04:

| What | SOL |
|------|-----|
| Rent of the `solend` program data | 1.19 |
| Rent of the `demo_oracle` program data | 0.29 |
| Two program accounts and the write fees | under 0.01 |
| Demo market: accounts, mints, vaults and prices | about 0.013 |
| Each price refresh | 0.000005 |
| **Free balance needed again to upgrade `solend`** (returned afterwards) | 1.19 |

Rent follows the size of the binaries. Check it with `solana rent <bytes> --url https://api.devnet.solana.com`.

## 2. Program keys

The files `target/deploy/solend-keypair.json` and `target/deploy/demo_oracle-keypair.json` give the programs their addresses, which the source declares. Git ignores them, and `cargo clean` deletes them. Back them up before anything else, and never commit or share them.

Both lines of each pair must print the same address:

```bash
solana-keygen pubkey target/deploy/solend-keypair.json
```

```bash
grep declare_id programs/solend/src/lib.rs
```

```bash
solana-keygen pubkey target/deploy/demo_oracle-keypair.json
```

```bash
grep declare_id programs/demo-oracle/src/lib.rs
```

On a fresh clone the original files are absent. A first build creates new ones. Adopt their addresses, build again, regenerate the web clients, then run every check and commit:

```bash
NO_DNA=1 anchor keys sync
```

```bash
NO_DNA=1 anchor build
```

```bash
pnpm --dir app generate
```

## 3. Build

```bash
NO_DNA=1 anchor build
```

Devnet no longer accepts new programs in SBPF versions 0 to 2 (SIMD-0500). This command must print 3:

```bash
od -An -tu4 -j48 -N4 target/deploy/solend.so
```

The figures above come from a build with platform tools v1.57. On a machine whose default tools differ, add `--tools-version v1.57` to `anchor build`.

## 4. Deploy the programs

Create a buffer keypair first. If a deploy stops halfway, running the same command again resumes from that buffer:

```bash
solana-keygen new --no-bip39-passphrase --silent --outfile ~/.config/solana/solend-buffer.json
```

```bash
solana program deploy target/deploy/demo_oracle.so --program-id target/deploy/demo_oracle-keypair.json --buffer ~/.config/solana/solend-buffer.json --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

```bash
solana program deploy target/deploy/solend.so --program-id target/deploy/solend-keypair.json --buffer ~/.config/solana/solend-buffer.json --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

> Without `--buffer`, a failed deploy prints a recovery phrase for a temporary account. Treat it as a secret: never paste such output into a chat, a ticket or an assistant.

SOL left in buffers can be listed, then recovered:

```bash
solana program show --buffers --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

```bash
solana program close --buffers --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

Confirm each program, its upgrade authority and its size:

```bash
solana program show 2iGjHE4R6AQgN86vrEeiYaHJqTfCrWe3W77CnmJPVtcz --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

```bash
solana program show 38CVrSmnQGWNV9fgQAuc1yGLrtj6yQFFaWPWYGRRBTVk --url https://api.devnet.solana.com --keypair ~/.config/solana/solend-devnet.json
```

## 5. Operator commands

`pnpm --dir app ops <command>` builds the transactions of the operator. Their rules:

* Without `--send`, a command only shows and simulates. `--authority <address>` does that without reading any key.
* With `--send`, it needs `--keypair`, simulates, then asks you to type the name of the cluster. A script cannot answer for you.
* The node must answer with the genesis hash of the cluster in the deployment file.
* Only the host of the RPC address is printed, since the rest often carries an API key.

### Create the demo market

Dry run first:

```bash
pnpm --dir app ops create-market --cluster devnet --out app/public/deployment.json --keypair ~/.config/solana/solend-devnet.json
```

Only the first transaction can be simulated before anything exists. Then send:

```bash
pnpm --dir app ops create-market --cluster devnet --out app/public/deployment.json --keypair ~/.config/solana/solend-devnet.json --send
```

This writes `app/public/deployment.json`, replacing the one of your local network. It is ignored by Git. The market takes several transactions: if it stops halfway, nothing is written, so start again with `--market-id 1`. The public node limits how fast it can be asked: the command waits and asks again when it answers HTTP 429.

For a private RPC node, add `--rpc <url> --ws <url>`. The app will read that address from the deployment file, so anyone who can load the app can read it.

### Keep prices fresh

Pools refuse a price older than five minutes. Leave this running in its own terminal while the market is in use:

```bash
pnpm --dir app ops prices --deployment app/public/deployment.json --every 120 --keypair ~/.config/solana/solend-devnet.json --send
```

One confirmation covers the loop, which only republishes what the chain holds. `--every` takes 30 to 240 seconds. A refresh that fails is reported and tried again at the next turn, so glance at that terminal. Ctrl+C stops it. To move a price, run it once with `--set tSOL=140`.

### Give test tokens to a wallet

Use a browser wallet set to Devnet, holding a little Devnet SOL. Replace the address:

```bash
pnpm --dir app ops give-tokens --deployment app/public/deployment.json --to <WALLET_ADDRESS> --keypair ~/.config/solana/solend-devnet.json --send
```

## 6. Smoke test

```bash
pnpm --dir app dev
```

- [ ] The app loads the pools and names Devnet.
- [ ] Supply some tUSDC, then withdraw part of it.
- [ ] Deposit tSOL as collateral and borrow tUSDC.
- [ ] Repay everything, then take the collateral back.
- [ ] Borrow again, lower the tSOL price with `prices --set`, and liquidate from a second wallet.
- [ ] Each transaction shows a review before the wallet asks for a signature.

On 2026-12-05 and 2026-12-06 every item ran on Devnet, signed by two accounts of one browser extension wallet, and the review was shown before each signature. With that wallet the app sent version 0 transactions, its fallback for wallets that do not announce version 1.

The public node sometimes refuses the WebSocket connection. It did so three times on 2026-12-06, and the app and `ops --send` reported a failure although each transaction had gone through. They now ask the node for the status of a signed transaction for up to 90 seconds before reporting a failure. This was tested on a local validator only. If a message still says the transaction may go through, look the signature up on the Solana Explorer or in the account's history before sending again.

## 7. Update risk parameters

Export what the chain holds. This reads only:

```bash
pnpm --dir app ops export --deployment app/public/deployment.json --out risk-output/devnet
```

Analyze, then apply one reviewed step. The synthetic prices describe no market, which is acceptable here only because the tokens are worthless:

```bash
(cd risk-engine && ../.venv/bin/python -m solend_risk analyze --synthetic --positions ../risk-output/devnet/positions.json --pool-config ../risk-output/devnet/pool-config.json --out ../risk-output/devnet)
```

```bash
(cd risk-engine && ../.venv/bin/python -m solend_risk apply --proposal ../risk-output/devnet/risk-proposal.json --pool-config ../risk-output/devnet/pool-config.json --symbol SOL --step --out ../risk-output/devnet/next-pool-config.json)
```

Read the new file and the warning about open positions. The dry run lists every value that would change. Replace the address with the one of the risk authority, which `export` prints:

```bash
pnpm --dir app ops risk-update --deployment app/public/deployment.json --config risk-output/devnet/next-pool-config.json --authority <RISK_AUTHORITY_ADDRESS>
```

```bash
pnpm --dir app ops risk-update --deployment app/public/deployment.json --config risk-output/devnet/next-pool-config.json --keypair ~/.config/solana/solend-devnet.json --send
```

## 8. Stop and roll back

Decide to stop when a balance or a debt looks wrong, when `BadDebtRealized` appears without a price crash, or when the oracle key may have leaked.

**Block new risk.** This stops deposits, new collateral and borrowing in every pool. Repayments, withdrawals and liquidations stay open by design:

```bash
pnpm --dir app ops pause --deployment app/public/deployment.json --block all --keypair ~/.config/solana/solend-devnet.json --send
```

`--pool tSOL` limits it to one pool, `--block none` resumes.

**Stop everything that needs a price.** Stop the price loop. After five minutes, borrowing, withdrawals by indebted borrowers and liquidations are refused until a price is published again. Debts keep accruing interest meanwhile.

**Return to an earlier build.** Check out the earlier tag, build, and run the `solana program deploy` command again: the program keeps its address. Account layouts must match. An older build cannot read accounts written with a different layout, so in that case create a new market instead.

**Leave a market behind.** Markets cannot be deleted. Create another one with a new `--market-id`.

Closing a program with `solana program close <PROGRAM_ID>` returns its rent, but that address can never be used again. This runbook does not need it.

If the deploy wallet leaks, treat the whole deployment as lost: create new keys, adopt new program addresses (section 2) and deploy again.

## Hosting the web app

See [`app/README.md`](../app/README.md#hosting-the-build). The build needs the Devnet `deployment.json` in `app/public/`.
