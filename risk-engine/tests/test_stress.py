import json

import pytest

from solend_risk.data import synthetic_market
from solend_risk.positions import PositionSnapshot, SnapshotError, load_snapshot
from solend_risk.stress import (
    StressScenario,
    correlated_scenario,
    price_drop_ladder,
    run_scenario,
)

PRICES = {"SOL": 150.0, "USDC": 1.0}


def bob(debt=6440.806274, collateral=100.0):
    return PositionSnapshot(
        owner="bob",
        collateral_symbol="SOL",
        collateral_amount=collateral,
        debt_symbol="USDC",
        debt_amount=debt,
        liquidation_threshold=0.80,
        liquidation_bonus=0.05,
    )


def test_health_factor():
    # 12 000 dollars of weighted collateral over 6 440.806274 of debt.
    assert bob().health_factor(PRICES) == pytest.approx(1.863121, abs=1e-6)


def test_a_position_without_debt_has_no_health_factor():
    assert bob(debt=0).health_factor(PRICES) is None


def test_a_missing_price_is_refused():
    with pytest.raises(SnapshotError, match="SOL"):
        bob().health_factor({"USDC": 1.0})


def test_a_health_factor_of_exactly_one_is_not_liquidatable():
    result = run_scenario(StressScenario("flat", {}), [bob(debt=12_000.0)], PRICES)

    assert result.liquidatable_positions == 0
    assert result.debt_at_risk_usd == 0.0


def test_a_shock_exposes_debt_and_may_leave_bad_debt():
    result = run_scenario(StressScenario("sol-60", {"SOL": -0.6}), [bob(), bob(debt=0)], PRICES)

    assert result.liquidatable_positions == 1
    assert result.debt_at_risk_usd == pytest.approx(6440.806274)
    assert result.bad_debt_usd == pytest.approx(6440.806274 - 6000 / 1.05)


def test_bad_debt_matches_the_walkthrough_variant():
    result = run_scenario(StressScenario("sol at 50", {"SOL": 50 / 150 - 1}), [bob()], PRICES)

    assert result.bad_debt_usd == pytest.approx(1678.901512, abs=1e-6)


def test_enough_collateral_means_no_bad_debt():
    result = run_scenario(StressScenario("sol-50", {"SOL": -0.5}), [bob()], PRICES)

    assert result.liquidatable_positions == 1
    assert result.bad_debt_usd == 0.0


def test_a_rising_debt_asset_also_liquidates():
    result = run_scenario(StressScenario("usdc doubles", {"USDC": 1.0}), [bob()], PRICES)

    assert result.liquidatable_positions == 1


@pytest.mark.parametrize("shock", [-1.5, float("nan")])
def test_an_impossible_shock_is_refused(shock):
    with pytest.raises(ValueError):
        StressScenario("broken", {"SOL": shock})


def test_exposure_grows_as_the_collateral_falls():
    positions = [bob(debt=4_000.0), bob(), bob(debt=9_000.0)]

    results = [run_scenario(s, positions, PRICES) for s in price_drop_ladder("SOL")]

    counts = [r.liquidatable_positions for r in results]
    assert counts == sorted(counts)
    assert counts[-1] == 3
    assert results[0].scenario == "SOL down 10%"
    assert results[0].shocks == {"SOL": -0.1}


def test_a_correlated_scenario_moves_followers_with_the_driver():
    market = synthetic_market(seed=7)

    scenario = correlated_scenario(market, "SOL", -0.30)

    assert scenario.shocks["SOL"] == -0.30
    assert -0.36 < scenario.shocks["mSOL"] < -0.24
    assert abs(scenario.shocks["USDC"]) < 0.01


def snapshot(**overrides):
    position = {
        "owner": "bob",
        "collateralSymbol": "SOL",
        "collateralAmount": 100,
        "debtSymbol": "USDC",
        "debtAmount": 8000,
        "liquidationThresholdBps": 8000,
        "liquidationBonusBps": 500,
    }
    position.update(overrides)
    return {"version": 1, "takenAt": "2026-12-01T00:00:00Z", "positions": [position]}


def test_a_snapshot_is_loaded(tmp_path):
    path = tmp_path / "positions.json"
    path.write_text(json.dumps(snapshot()))

    positions = load_snapshot(path)

    assert positions[0].liquidation_threshold == 0.8
    assert positions[0].liquidation_bonus == 0.05


@pytest.mark.parametrize(
    "content",
    [json.dumps(snapshot(debtAmount=-1)), json.dumps(snapshot(extra=1)), "{not json"],
)
def test_a_malformed_snapshot_is_refused(tmp_path, content):
    path = tmp_path / "positions.json"
    path.write_text(content)

    with pytest.raises(SnapshotError):
        load_snapshot(path)


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "1e999", "1" + "0" * 400])
def test_an_amount_that_is_not_a_finite_number_is_refused(tmp_path, literal):
    path = tmp_path / "positions.json"
    path.write_text(json.dumps(snapshot(debtAmount=8000)).replace("8000,", f"{literal},", 1))

    with pytest.raises(SnapshotError, match="finite"):
        load_snapshot(path)
