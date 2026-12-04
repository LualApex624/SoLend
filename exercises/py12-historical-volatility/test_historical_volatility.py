"""Expected values come from hand calculations, cross checked with a separate decimal script."""

import math

import pytest
from historical_volatility import historical_volatility

FLAT = pytest.approx(0.0, abs=1e-9)
# Up 50% then down a third: the two log returns are exact opposites.
ROUND_TRIP = pytest.approx(10.9550639588, abs=1e-8)


def test_a_constant_price_has_no_volatility():
    assert historical_volatility([100.0, 100.0, 100.0, 100.0]) == FLAT


def test_a_steady_growth_has_no_volatility():
    # Every day gains the same 10%: the returns do not spread at all.
    assert historical_volatility([100.0, 110.0, 121.0, 133.1]) == FLAT


def test_alternating_moves():
    up = 100.0 * math.exp(0.01)
    # Four returns of plus or minus 0.01 around a mean of zero:
    # sample variance 4 x 0.0001 / 3, then a square root and 365 days.
    volatility = historical_volatility([100.0, up, 100.0, up, 100.0])

    assert volatility == pytest.approx(0.2206052281, abs=1e-9)


def test_the_mean_return_is_removed():
    # Log returns of 0.02 then 0.04: both gains, spread of 0.02 / sqrt(2) a day.
    closes = [100.0, 100.0 * math.exp(0.02), 100.0 * math.exp(0.06)]

    assert historical_volatility(closes) == pytest.approx(0.2701851217, abs=1e-9)


def test_returns_are_logarithmic():
    assert historical_volatility([100.0, 150.0, 100.0]) == ROUND_TRIP


def test_an_uneven_series():
    volatility = historical_volatility([200.0, 210.0, 189.0, 207.9])

    assert isinstance(volatility, float)
    assert volatility == pytest.approx(2.0067085101, abs=1e-8)


def test_the_price_unit_does_not_matter():
    volatility = historical_volatility([200_000.0, 210_000.0, 189_000.0, 207_900.0])

    assert volatility == pytest.approx(2.0067085101, abs=1e-8)


def test_the_number_of_days_in_a_year_can_change():
    up = 100.0 * math.exp(0.01)

    volatility = historical_volatility([100.0, up, 100.0, up, 100.0], days_per_year=252)

    assert volatility == pytest.approx(0.1833030278, abs=1e-9)


def test_a_tuple_of_integers_is_accepted():
    assert historical_volatility((100, 150, 100)) == ROUND_TRIP


def test_the_input_is_left_untouched():
    closes = [200.0, 210.0, 189.0, 207.9]

    historical_volatility(closes)

    assert closes == [200.0, 210.0, 189.0, 207.9]


@pytest.mark.parametrize("closes", [[], [100.0], [100.0, 110.0]])
def test_fewer_than_three_closes_are_refused(closes):
    with pytest.raises(ValueError):
        historical_volatility(closes)


@pytest.mark.parametrize(
    "closes",
    [
        [100.0, 0.0, 110.0],
        [100.0, 110.0, -5.0],
        # Every ratio of two negative prices is positive: the logarithm will not complain.
        [-100.0, -110.0, -121.0],
        [math.nan, 100.0, 110.0],
        [100.0, math.inf, 110.0],
    ],
)
def test_a_price_that_is_not_positive_and_finite_is_refused(closes):
    with pytest.raises(ValueError):
        historical_volatility(closes)
