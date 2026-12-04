"""Assembles the two files the engine produces."""

import json
from collections import Counter
from dataclasses import asdict, dataclass
from datetime import UTC, datetime

from solend_risk.contracts import validate
from solend_risk.data import DataSource, MarketData
from solend_risk.metrics import AssetMetrics, analyse, correlation_matrix
from solend_risk.positions import PositionSnapshot
from solend_risk.proposal import propose
from solend_risk.stress import StressResult, correlated_scenario, price_drop_ladder, run_scenario

VERSION = 1
CORRELATED_SHOCK = -0.30
DECIMALS = 6


@dataclass(frozen=True)
class Window:
    start: str
    end: str
    observations: int


@dataclass(frozen=True)
class RiskReport:
    generated_at: str
    data_source: DataSource
    window: Window
    assets: list[AssetMetrics]
    symbols: list[str]
    correlations: list[list[float]]
    driver: str
    stress_tests: list[StressResult]

    def to_dict(self) -> dict:
        document = {
            "version": VERSION,
            "generatedAt": self.generated_at,
            "dataSource": asdict(self.data_source),
            "window": asdict(self.window),
            "assets": [
                {
                    "symbol": a.symbol,
                    "annualizedVolatility": round(a.annualized_volatility, DECIMALS),
                    "maxDrawdown": round(a.max_drawdown, DECIMALS),
                    "riskScore": round(a.risk_score, 1),
                    "riskGrade": a.risk_grade,
                }
                for a in self.assets
            ],
            "correlations": {
                "symbols": self.symbols,
                "matrix": [[round(value, DECIMALS) for value in row] for row in self.correlations],
            },
            "stressTests": [
                {
                    "scenario": s.scenario,
                    "shocks": {k: round(v, DECIMALS) for k, v in s.shocks.items()},
                    "liquidatablePositions": s.liquidatable_positions,
                    "debtAtRiskUsd": round(s.debt_at_risk_usd, DECIMALS),
                    "badDebtUsd": round(s.bad_debt_usd, DECIMALS),
                }
                for s in self.stress_tests
            ],
        }
        validate(document, "risk-report.schema.json")
        return document

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), indent=2) + "\n"


def timestamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def main_collateral(market: MarketData, positions: list[PositionSnapshot]) -> str:
    """The collateral most positions rely on, else the first asset."""
    counts = Counter(p.collateral_symbol for p in positions if p.debt_amount > 0)
    return counts.most_common(1)[0][0] if counts else market.symbols[0]


def analyze(
    market: MarketData,
    positions: list[PositionSnapshot],
    now: datetime,
    driver: str | None = None,
) -> RiskReport:
    driver = driver or main_collateral(market, positions)
    market.history(driver)
    scenarios = price_drop_ladder(driver)
    scenarios.append(correlated_scenario(market, driver, CORRELATED_SHOCK))
    prices = market.latest_prices()
    symbols, matrix = correlation_matrix(market.closes)
    dates = market.closes.index
    return RiskReport(
        generated_at=timestamp(now),
        data_source=market.source,
        window=Window(str(dates[0].date()), str(dates[-1].date()), len(dates)),
        assets=[analyse(market.history(symbol)) for symbol in market.symbols],
        symbols=symbols,
        correlations=matrix,
        driver=driver,
        stress_tests=[run_scenario(s, positions, prices) for s in scenarios],
    )


def build_proposal_file(market: MarketData, symbols: list[str], now: datetime) -> dict:
    proposals = [propose(market.history(symbol)) for symbol in symbols]
    for proposal in proposals:
        proposal.validate()
    document = {
        "version": VERSION,
        "generatedAt": timestamp(now),
        "dataSource": asdict(market.source),
        "proposals": [
            {
                "symbol": p.symbol,
                "rationale": p.rationale,
                "ltvBps": p.ltv_bps,
                "liquidationThresholdBps": p.liquidation_threshold_bps,
                "liquidationBonusBps": p.liquidation_bonus_bps,
            }
            for p in proposals
        ],
    }
    validate(document, "risk-proposal.schema.json")
    return document
