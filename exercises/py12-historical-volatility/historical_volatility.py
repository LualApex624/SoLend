"""Exercise 12: annualized historical volatility of a series of daily closes."""

from collections.abc import Sequence


def historical_volatility(closes: Sequence[float], days_per_year: int = 365) -> float:
    """Returns the annualized sample standard deviation of the daily log returns.

    `closes` holds one closing price per day, oldest first. The result is a ratio:
    0.8 means 80% a year.

    Raises ValueError for fewer than three closes, or for any close that is not a
    positive finite number.
    """
    raise NotImplementedError("write your answer here")
