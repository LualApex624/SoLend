"""Command line entry point. Reads and writes files; signs and sends nothing."""

import argparse
import json
import math
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from solend_risk.charts import drawdown_chart, exposure_chart
from solend_risk.contracts import read_json
from solend_risk.data import DataError, MarketData, load_csv, synthetic_market
from solend_risk.pool_config import apply_proposal
from solend_risk.positions import load_snapshot
from solend_risk.proposal import ParameterProposal
from solend_risk.report import RiskReport, analyze, build_proposal_file
from solend_risk.stress import LADDER_PERCENTS


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="solend_risk", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    run = commands.add_parser("analyze", help="write a risk report, a proposal and charts")
    source = run.add_mutually_exclusive_group(required=True)
    source.add_argument("--synthetic", action="store_true", help="use invented prices")
    source.add_argument("--prices", type=Path, help="CSV file: date, then one column per asset")
    run.add_argument("--description", help="where the CSV prices come from")
    run.add_argument("--seed", type=int, default=7)
    run.add_argument("--days", type=int, default=365)
    run.add_argument("--positions", type=Path, help="positions snapshot for stress tests")
    run.add_argument("--pool-config", type=Path, help="propose only for its collateral pools")
    run.add_argument("--driver", help="asset whose fall the stress tests follow")
    run.add_argument("--out", type=Path, default=Path("risk-output"))
    run.set_defaults(handler=run_analyze)

    merge = commands.add_parser("apply", help="merge a reviewed proposal into a pool config")
    merge.add_argument("--proposal", type=Path, required=True)
    merge.add_argument("--pool-config", type=Path, required=True)
    merge.add_argument("--symbol", required=True)
    merge.add_argument("--step", action="store_true", help="move a large decrease one step")
    merge.add_argument("--out", type=Path, required=True)
    merge.set_defaults(handler=run_apply)
    return parser


def load_market(args: argparse.Namespace) -> MarketData:
    if args.synthetic:
        return synthetic_market(args.seed, args.days)
    if not args.description:
        raise DataError("--description is required with --prices, to record their origin")
    return load_csv(args.prices, args.description)


def collateral_symbols(args: argparse.Namespace, market: MarketData) -> list[str]:
    if not args.pool_config:
        return market.symbols
    config = read_json(args.pool_config, "pool-config.schema.json")
    return [p["symbol"] for p in config["pools"] if p["liquidationThresholdBps"] > 0]


def run_analyze(args: argparse.Namespace) -> None:
    market = load_market(args)
    positions = load_snapshot(args.positions) if args.positions else []
    now = datetime.now(UTC)
    report = analyze(market, positions, now, args.driver)
    proposal = build_proposal_file(market, collateral_symbols(args, market), now)
    args.out.mkdir(parents=True, exist_ok=True)
    ladder = report.stress_tests[: len(LADDER_PERCENTS)]
    files = {
        "risk-report.json": report.to_json(),
        "risk-proposal.json": json.dumps(proposal, indent=2) + "\n",
        "drawdown.svg": drawdown_chart(market),
        "exposure.svg": exposure_chart(market, report.driver, ladder),
    }
    for name, content in files.items():
        (args.out / name).write_text(content)
    print_summary(report, proposal, args.out)


def print_summary(report: RiskReport, proposal: dict, out: Path) -> None:
    print(f"Data: {report.data_source.kind}. {report.data_source.description}")
    print(f"{'asset':8}{'volatility':>12}{'drawdown':>10}{'score':>7}  grade")
    for a in report.assets:
        print(
            f"{a.symbol:8}{a.annualized_volatility:>12.1%}{a.max_drawdown:>10.1%}"
            f"{a.risk_score:>7.0f}  {a.risk_grade}"
        )
    print(f"\n{'scenario':40}{'positions':>10}{'debt at risk':>15}{'bad debt':>13}")
    for s in report.stress_tests:
        print(
            f"{s.scenario:40}{s.liquidatable_positions:>10}"
            f"{s.debt_at_risk_usd:>15,.2f}{s.bad_debt_usd:>13,.2f}"
        )
    print()
    for p in proposal["proposals"]:
        print(
            f"{p['symbol']}: LTV {p['ltvBps']} bps, threshold {p['liquidationThresholdBps']} bps, "
            f"bonus {p['liquidationBonusBps']} bps"
        )
    print(f"\nFiles written to {out}")


def run_apply(args: argparse.Namespace) -> None:
    proposal_file = read_json(args.proposal, "risk-proposal.schema.json")
    config = read_json(args.pool_config, "pool-config.schema.json")
    entry = next((p for p in proposal_file["proposals"] if p["symbol"] == args.symbol), None)
    if entry is None:
        raise DataError(f"the proposal file has nothing for {args.symbol}")
    proposal = ParameterProposal(
        entry["symbol"],
        entry["ltvBps"],
        entry["liquidationThresholdBps"],
        entry["liquidationBonusBps"],
        entry["rationale"],
    )
    result = apply_proposal(config, proposal, int(time.time()), args.step)
    args.out.write_text(json.dumps(result.config, indent=2) + "\n")
    source = proposal_file["dataSource"]
    print(f"Proposal built on {source['kind']} data. {source['description']}")
    print(f"{args.symbol}: {entry['rationale']}")
    for field, before, after in result.changes:
        print(f"  {field}: {before} to {after}")
    if result.liquidatable_below is not None:
        print(liquidation_warning(result.liquidatable_below))
    if not result.complete:
        print("This is one step towards the proposed threshold. Run again after one hour.")
    print(f"Written to {args.out}. Nothing was signed or sent.")
    print("The risk authority reviews this file and signs update_risk_config separately.")


def liquidation_warning(reach: float) -> str:
    if math.isinf(reach):
        return "Warning: once signed, every open debt on this collateral becomes liquidatable."
    return (
        f"Warning: once signed, any position with a health factor under {reach:.4f} today "
        "becomes liquidatable."
    )


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        args.handler(args)
    except (ValueError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0
