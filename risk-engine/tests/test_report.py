import json
from datetime import UTC, datetime
from pathlib import Path

import jsonschema
import pytest

from solend_risk.data import synthetic_market
from solend_risk.positions import PositionSnapshot
from solend_risk.report import analyze, build_proposal_file

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
NOW = datetime(2026, 12, 4, 12, 0, tzinfo=UTC)


def schema(name):
    return json.loads((CONTRACTS / name).read_text())


@pytest.fixture(scope="module")
def market():
    return synthetic_market(seed=7)


@pytest.fixture(scope="module")
def positions():
    return [PositionSnapshot("bob", "SOL", 100.0, "USDC", 8000.0, 0.80, 0.05)]


def test_the_report_follows_its_contract(market, positions):
    report = analyze(market, positions, now=NOW)

    document = json.loads(report.to_json())

    jsonschema.validate(document, schema("risk-report.schema.json"))
    assert document["generatedAt"] == "2026-12-04T12:00:00Z"
    assert document["dataSource"]["kind"] == "synthetic"
    assert document["window"]["observations"] == len(market.closes)
    assert [a["symbol"] for a in document["assets"]] == ["SOL", "mSOL", "USDC"]
    assert len(document["correlations"]["matrix"]) == 3


def test_synthetic_assets_look_like_what_they_imitate(market, positions):
    assets = {a.symbol: a for a in analyze(market, positions, now=NOW).assets}

    assert 0.5 < assets["SOL"].annualized_volatility < 1.3
    assert assets["USDC"].annualized_volatility < 0.05
    assert assets["USDC"].risk_grade == "low"


def test_the_report_holds_the_ladder_and_the_correlated_shock(market, positions):
    names = [s.scenario for s in analyze(market, positions, now=NOW).stress_tests]

    assert "SOL down 10%" in names
    assert "SOL down 30% with correlated moves" in names


def test_without_positions_stress_tests_expose_nothing(market):
    report = analyze(market, [], now=NOW)

    assert all(s.liquidatable_positions == 0 for s in report.stress_tests)


def test_the_proposal_follows_its_contract(market):
    document = build_proposal_file(market, ["SOL", "mSOL"], now=NOW)

    jsonschema.validate(document, schema("risk-proposal.schema.json"))
    assert [p["symbol"] for p in document["proposals"]] == ["SOL", "mSOL"]
    assert document["dataSource"]["kind"] == "synthetic"
    assert "volatility" in document["proposals"][0]["rationale"]


def test_the_same_inputs_give_the_same_files(market, positions):
    assert (
        analyze(market, positions, now=NOW).to_json()
        == analyze(synthetic_market(seed=7), positions, now=NOW).to_json()
    )
