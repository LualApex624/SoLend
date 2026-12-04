import json
import math
import re
from pathlib import Path

import pandas as pd
import pytest

from solend_risk import bounds
from solend_risk.contracts import CONTRACTS
from solend_risk.proposal import (
    ParameterProposal,
    ProposalError,
    derive_parameters,
    estimate_shock,
)

CONFIG_RS = Path(__file__).resolve().parents[2] / "programs/solend/src/state/config.rs"


@pytest.mark.parametrize(
    "name",
    [
        "MAX_LTV_BPS",
        "MAX_LIQUIDATION_THRESHOLD_BPS",
        "MAX_LIQUIDATION_BONUS_BPS",
        "MAX_THRESHOLD_DECREASE_BPS",
        "THRESHOLD_COOLDOWN_SECS",
    ],
)
def test_bounds_match_the_program(name):
    declared = re.search(rf"const {name}: \w+ = ([\d_]+);", CONFIG_RS.read_text())

    assert declared is not None
    assert getattr(bounds, name) == int(declared.group(1).replace("_", ""))


@pytest.mark.parametrize(
    ("field", "low", "high"),
    [
        ("maxPriceAgeSecs", "MIN_PRICE_AGE_SECS", "MAX_PRICE_AGE_SECS"),
        ("maxConfidenceBps", "MIN_CONFIDENCE_BPS", "MAX_CONFIDENCE_BPS"),
    ],
)
def test_the_price_filter_limits_of_the_schema_match_the_program(field, low, high):
    schema = json.loads((CONTRACTS / "pool-config.schema.json").read_text())
    rules = schema["properties"]["pools"]["items"]["properties"][field]
    source = CONFIG_RS.read_text()

    for name, value in ((low, rules["minimum"]), (high, rules["maximum"])):
        declared = re.search(rf"const {name}: \w+ = ([\d_]+);", source)
        assert declared is not None
        assert value == int(declared.group(1).replace("_", ""))


def test_a_calm_price_keeps_the_normal_law_estimate():
    closes = pd.Series([100.0] * 40)

    assert estimate_shock(closes, volatility=0.9) == pytest.approx(2.326 * 0.9 * math.sqrt(3 / 365))


def test_an_observed_crash_outweighs_the_normal_law():
    closes = pd.Series([100.0] * 20 + [50.0] * 20)

    assert estimate_shock(closes, volatility=0.01) > 0.2


def test_a_shock_never_exceeds_the_whole_price():
    assert estimate_shock(pd.Series([100.0] * 10), volatility=50.0) == 1.0


@pytest.mark.parametrize(
    ("shock", "grade", "expected"),
    [
        (0.19, "medium", (6700, 7700, 500)),
        # 0.84 / 1.05 is 0.7999999999999999 in floating point and must stay 80%.
        (0.16, "medium", (7200, 8000, 500)),
        (0.0, "low", (9000, 9500, 400)),
        (0.30, "high", (5000, 6500, 700)),
        (0.99, "extreme", (0, 0, 0)),
    ],
)
def test_derive_parameters(shock, grade, expected):
    proposal = derive_parameters("SOL", shock, grade)

    assert (
        proposal.ltv_bps,
        proposal.liquidation_threshold_bps,
        proposal.liquidation_bonus_bps,
    ) == expected
    proposal.validate()
    assert proposal.rationale


def test_every_derived_proposal_respects_the_program_bounds():
    for grade in ("low", "medium", "high", "extreme"):
        for percent in range(101):
            derive_parameters("SOL", percent / 100, grade).validate()


@pytest.mark.parametrize(
    ("ltv", "threshold", "bonus"),
    [
        (8000, 8000, 500),
        (9100, 9500, 100),
        (8000, 9600, 100),
        (5000, 6000, 2100),
        (8000, 9500, 600),
        (100, 0, 0),
        (-1, 100, 0),
    ],
)
def test_a_proposal_outside_the_bounds_is_refused(ltv, threshold, bonus):
    with pytest.raises(ProposalError):
        ParameterProposal("SOL", ltv, threshold, bonus, "test").validate()


def test_a_non_collateral_proposal_is_allowed():
    ParameterProposal("USDC", 0, 0, 0, "not a collateral").validate()
