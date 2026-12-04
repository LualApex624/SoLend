import math
import statistics

import pandas as pd
import pytest

from solend_risk.data import DataError, PriceHistory
from solend_risk.metrics import (
    annualized_volatility,
    beta,
    correlation_matrix,
    max_drawdown,
    risk_grade,
    risk_score,
)


def series(*closes):
    return pd.Series(closes, dtype=float)


def test_log_returns():
    returns = PriceHistory("SOL", series(100, 110, 99)).log_returns()

    assert returns.tolist() == pytest.approx([math.log(1.1), math.log(0.9)])


def test_volatility_is_the_annualized_sample_deviation_of_log_returns():
    volatility = annualized_volatility(series(100, 110, 99, 99))

    daily = statistics.stdev([math.log(1.1), math.log(0.9), 0.0])
    assert volatility == pytest.approx(daily * math.sqrt(365))
    assert volatility == pytest.approx(1.9177, abs=1e-3)


def test_a_constant_price_has_no_volatility():
    assert annualized_volatility(series(1, 1, 1, 1)) == 0.0


def test_volatility_needs_two_returns():
    with pytest.raises(DataError):
        annualized_volatility(series(100, 110))


@pytest.mark.parametrize(
    ("closes", "expected"),
    [
        ((100, 120, 90, 130, 117), 0.25),
        ((100, 110, 120), 0.0),
        # The low of 50 came before the high of 200: only a fall after a peak counts.
        ((100, 50, 200, 150), 0.5),
        ((100, 80, 90, 60), 0.4),
    ],
)
def test_max_drawdown(closes, expected):
    assert max_drawdown(series(*closes)) == pytest.approx(expected)


def frame(**columns):
    return pd.DataFrame(columns, dtype=float)


def test_correlation_of_returns():
    closes = frame(
        A=[100, 110, 99, 120], B=[200, 220, 198, 240], C=[1 / 100, 1 / 110, 1 / 99, 1 / 120]
    )

    symbols, matrix = correlation_matrix(closes)

    assert symbols == ["A", "B", "C"]
    assert matrix[0] == pytest.approx([1.0, 1.0, -1.0])
    assert all(-1.0 <= value <= 1.0 for row in matrix for value in row)


def test_a_constant_asset_correlates_with_nothing_but_itself():
    _, matrix = correlation_matrix(frame(SOL=[100, 110, 99], USDC=[1, 1, 1]))

    assert matrix == [[1.0, 0.0], [0.0, 1.0]]


def test_beta_measures_how_much_one_asset_follows_another():
    driver = [100.0]
    follower = [100.0]
    for move in (0.10, -0.20, 0.05, -0.02):
        driver.append(driver[-1] * math.exp(move))
        follower.append(follower[-1] * math.exp(move / 2))

    assert beta(series(*follower), series(*driver)) == pytest.approx(0.5)
    assert beta(series(*driver), series(*driver)) == pytest.approx(1.0)


def test_beta_against_a_constant_driver_is_zero():
    assert beta(series(100, 110, 99), series(1, 1, 1)) == 0.0


@pytest.mark.parametrize(
    ("volatility", "drawdown", "expected"),
    [(0.0, 0.0, 0.0), (1.5, 0.8, 100.0), (0.75, 0.4, 50.0), (9.0, 1.0, 100.0), (1.5, 0.0, 50.0)],
)
def test_risk_score(volatility, drawdown, expected):
    assert risk_score(volatility, drawdown) == pytest.approx(expected)


@pytest.mark.parametrize(
    ("score", "grade"),
    [
        (0, "low"),
        (19.9, "low"),
        (20, "medium"),
        (44.9, "medium"),
        (45, "high"),
        (69.9, "high"),
        (70, "extreme"),
        (100, "extreme"),
    ],
)
def test_risk_grade(score, grade):
    assert risk_grade(score) == grade
