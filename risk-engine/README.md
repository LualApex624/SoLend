# SoLend risk engine

Off chain analysis of collateral risk. It reads prices and positions, writes files, and holds no key: nothing here can sign or send a transaction.

> The bundled price series are **synthetic**. They describe no market, and parameters derived from them must not be read as advice.

## Install

```bash
python3 -m venv .venv
.venv/bin/pip install -r risk-engine/requirements.txt
```

## Analyze

Run from this directory:

```bash
../.venv/bin/python -m solend_risk analyze --synthetic --positions examples/positions.json --pool-config examples/pool-config.json
```

To use your own prices, give a CSV file with a `date` column (YYYY-MM-DD, strictly increasing) and one column of daily closes per asset. A few missing days pass; weekly or hourly series and repeated column names are refused:

```bash
../.venv/bin/python -m solend_risk analyze --prices prices.csv --description "where these prices come from"
```

The command writes into `risk-output/`:

| File | Content | Schema |
|------|---------|--------|
| `risk-report.json` | Volatility, max drawdown, risk grade, correlations, stress tests | `contracts/risk-report.schema.json` |
| `risk-proposal.json` | Suggested LTV, liquidation threshold and bonus | `contracts/risk-proposal.schema.json` |
| `drawdown.svg` | Fall of each asset below its previous peak | |
| `exposure.svg` | Debt exposed for each size of price drop | |

## Apply a reviewed proposal

```bash
../.venv/bin/python -m solend_risk apply --proposal risk-output/risk-proposal.json --pool-config examples/pool-config.json --symbol SOL --step --out risk-output/next-pool-config.json
```

`apply` changes three parameters of one pool and refuses what the program would refuse: bounds (price age 30 to 300 seconds, price confidence 50 to 500 bps among them), `LTV < threshold`, `threshold × (1 + bonus) < 100%`, a threshold decrease above 500 bps, or a second decrease within an hour. With `--step`, a larger decrease moves 500 bps at a time. Export the on chain configuration again before each step, with `pnpm --dir app ops export`.

A lower threshold reaches positions that are already open, so `apply` prints the health factor under which they become liquidatable once the change is signed. It also writes `lastThresholdDecreaseAt` into the new file, so that running it again on its own output waits for the cooldown. That date describes the file only: the program starts its own clock when the change is signed.

The result is a file. The risk authority reviews it and signs `update_risk_config` with `pnpm --dir app ops risk-update` and its own key. The program checks every rule again. The [Devnet runbook](../docs/devnet.md#7-update-risk-parameters) shows the whole loop.

## How a proposal is computed

1. Annualized volatility: sample standard deviation of daily log returns, times the square root of 365.
2. Estimated drop over 3 days: the larger of a normal law estimate (`2.326 × volatility × sqrt(3 / 365)`) and the 99th percentile of observed 3 day losses.
3. Bonus from the risk grade: 4%, 5%, 7% or 10%.
4. Threshold: `(1 − drop) / (1 + bonus)`, rounded down to a whole percent, at most 95%.
5. LTV: the threshold minus half the drop (at least 5 points), at most 90%.

The risk score is the average of volatility (saturating at 150%) and max drawdown (saturating at 80%), from 0 to 100. These rules are a readable heuristic. They are not calibrated on liquidation data.

## Limits

* Past prices say nothing certain about future ones. Three days may be too short or too long for a liquidation.
* Liquidity, oracle failure and slippage during a crash are not modelled.
* Stress tests assume every liquidatable position is eventually liquidated at the shocked price.
* Python floating point is used for analysis only. Amounts on chain are integers.

## Test

```bash
.venv/bin/pytest -q risk-engine
.venv/bin/ruff check risk-engine
```
