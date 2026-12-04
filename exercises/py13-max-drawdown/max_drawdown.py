"""Exercise 13: the deepest fall below a previous peak, and when it happened."""

from collections.abc import Sequence
from typing import NamedTuple


class Drawdown(NamedTuple):
    # Fall as a ratio of the peak: 0.25 means a quarter was lost.
    depth: float
    # Positions in the series, starting at 0.
    peak: int
    trough: int


def find_max_drawdown(closes: Sequence[float]) -> Drawdown:
    """Returns the deepest relative fall from a close to a later close.

    `closes` is ordered from the oldest to the newest. A series that never falls
    gives Drawdown(0.0, 0, 0).

    Raises ValueError for an empty series, or for any close that is not a positive
    finite number.
    """
    raise NotImplementedError("write your answer here")
