# SoLend web app

> **Educational project. Not audited. Localnet and Devnet only.** The app refuses a mainnet endpoint.

A React single page app that reads the market straight from an RPC node and prepares transactions for a wallet to sign. There is no backend.

## Run it on this machine

Build the programs at the repository root first, then install the pinned dependencies:

```bash
NO_DNA=1 anchor build
```

```bash
pnpm --dir app install --frozen-lockfile
```

Start a local validator with a demo market, and keep it running:

```bash
pnpm --dir app localnet
```

In a second terminal:

```bash
pnpm --dir app dev
```

Open <http://localhost:5173>. In the wallet menu, create a temporary test wallet (it lives in the tab only) and ask for test funds.

The script never reads your Solana wallet: it creates throwaway keys in memory. The test faucet answers this machine only. `solana-test-validator` itself listens on every network interface (ports 8899, 8900 and 9900), so keep your firewall on when the network is not yours.

## Operator commands

`pnpm --dir app ops` lists them: `export`, `risk-update`, `pause`, `create-market`, `prices` and `give-tokens`. Each one that builds a transaction is a dry run until `--send`, which needs `--keypair` and the name of the cluster typed in a terminal. The [Devnet runbook](../docs/devnet.md) shows every command.

## How the app finds its market

It reads `public/deployment.json` at run time (written by `pnpm localnet`, ignored by Git):

| Field | Meaning |
|-------|---------|
| `cluster` | `localnet` or `devnet` |
| `rpcUrl`, `rpcSubscriptionsUrl` | RPC endpoints, local ones for `localnet` |
| `market` | market account address |
| `pools` | `symbol`, `name`, `pool`, `priceAccount`, optional `riskSymbol` matching the risk report |
| `faucetUrl` | localnet only |

Before anything else the app asks the node for its genesis hash and stops when it does not fit `cluster`: mainnet is always refused, `devnet` must answer as Devnet, and `localnet` may not be a public network.

The risk view reads `public/risk/risk-report.json` and `public/risk/risk-proposal.json`. The committed copies come from synthetic prices and are labelled as such on screen.

## Hosting the build

`pnpm build` writes a content security policy into `index.html`. It cannot forbid other sites from framing the app, so the host must send this HTTP header as well:

```text
Content-Security-Policy: frame-ancestors 'none'
```

## Layout

| Folder | Content |
|--------|---------|
| `src/math` | Pure mirror of the program arithmetic, in `bigint` |
| `src/chain` | Account reading, instruction building, simulation and sending |
| `src/ui` | Views and controls |
| `src/generated` | Codama clients, rebuilt with `pnpm generate` after `anchor build` |
| `scripts/localnet` | Local validator, demo market and faucet |
| `scripts/ops` | Operator commands |
| `tests`, `e2e` | Unit tests and browser journeys |

## Checks

```bash
pnpm --dir app lint && pnpm --dir app typecheck && pnpm --dir app test && pnpm --dir app build
```

Browser journeys start their own validator and need a built program. Install the browser once:

```bash
pnpm --dir app exec playwright install chromium
```

```bash
pnpm --dir app e2e
```
