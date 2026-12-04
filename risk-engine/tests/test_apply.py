import copy

import pytest

from solend_risk.pool_config import ApplyError, apply_proposal
from solend_risk.proposal import ParameterProposal

NOW = 1_800_000_000


def config(**overrides):
    pool = {
        "symbol": "SOL",
        "ltvBps": 7000,
        "liquidationThresholdBps": 8000,
        "liquidationBonusBps": 500,
        "supplyCap": "1000000000000000",
        "collateralCap": "1000000000000000",
        "borrowCap": "1000000000000000",
        "minBorrow": "100000000",
        "maxPriceAgeSecs": 60,
        "maxConfidenceBps": 200,
    }
    pool.update(overrides)
    return {"version": 1, "pools": [pool]}


def proposal(ltv=6700, threshold=7700, bonus=500, symbol="SOL"):
    return ParameterProposal(symbol, ltv, threshold, bonus, "test")


def test_only_the_three_proposed_parameters_change():
    before = config()
    untouched = copy.deepcopy(before)

    after = apply_proposal(before, proposal(), now=NOW)

    expected = config(ltvBps=6700, liquidationThresholdBps=7700, lastThresholdDecreaseAt=NOW)
    assert after.config == expected
    assert before == untouched
    assert after.complete


def test_an_unknown_pool_is_refused():
    with pytest.raises(ApplyError, match="DOGE"):
        apply_proposal(config(), proposal(symbol="DOGE"), now=NOW)


def test_a_large_threshold_decrease_is_refused():
    with pytest.raises(ApplyError, match="ThresholdDecreaseTooLarge"):
        apply_proposal(config(), proposal(ltv=5000, threshold=6000), now=NOW)


def test_a_large_decrease_can_be_taken_one_step_at_a_time():
    after = apply_proposal(config(), proposal(ltv=5000, threshold=6000), now=NOW, step=True)

    pool = after.config["pools"][0]
    assert (pool["ltvBps"], pool["liquidationThresholdBps"]) == (5000, 7500)
    assert not after.complete


def test_a_second_decrease_waits_for_the_cooldown():
    recent = config(lastThresholdDecreaseAt=NOW - 3599)

    with pytest.raises(ApplyError, match="ThresholdCooldownActive"):
        apply_proposal(recent, proposal(), now=NOW)

    apply_proposal(config(lastThresholdDecreaseAt=NOW - 3600), proposal(), now=NOW)


def test_the_cooldown_does_not_delay_an_increase():
    recent = config(lastThresholdDecreaseAt=NOW)

    apply_proposal(recent, proposal(ltv=7500, threshold=8500), now=NOW)


def test_a_step_that_breaks_a_cross_field_rule_is_refused():
    wide = config(ltvBps=9000, liquidationThresholdBps=9500, liquidationBonusBps=100)

    with pytest.raises(ApplyError, match="InvalidRiskConfig"):
        apply_proposal(wide, proposal(ltv=3000, threshold=4000, bonus=2000), now=NOW, step=True)


def test_a_config_outside_its_schema_is_refused():
    broken = config()
    broken["pools"][0]["supplyCap"] = 5

    with pytest.raises(ApplyError, match="pool config"):
        apply_proposal(broken, proposal(), now=NOW)


def test_a_decrease_is_dated_so_a_rerun_on_its_own_output_waits():
    first = apply_proposal(config(), proposal(ltv=5000, threshold=6000), now=NOW, step=True)

    with pytest.raises(ApplyError, match="ThresholdCooldownActive"):
        apply_proposal(first.config, proposal(ltv=5000, threshold=6000), now=NOW + 60, step=True)


def test_an_increase_leaves_no_date():
    after = apply_proposal(config(), proposal(ltv=7500, threshold=8500), now=NOW)

    assert "lastThresholdDecreaseAt" not in after.config["pools"][0]
    assert after.liquidatable_below is None


def test_a_decrease_says_which_healthy_positions_it_opens_to_liquidation():
    after = apply_proposal(config(), proposal(), now=NOW)

    # A health factor is proportional to the threshold.
    assert after.liquidatable_below == pytest.approx(8000 / 7700)


@pytest.mark.parametrize(("field", "value"), [("maxPriceAgeSecs", 29), ("maxConfidenceBps", 49)])
def test_price_filters_below_the_program_floors_are_refused(field, value):
    with pytest.raises(ApplyError, match=field):
        apply_proposal(config(**{field: value}), proposal(), now=NOW)
