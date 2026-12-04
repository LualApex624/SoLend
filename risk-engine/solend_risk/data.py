"""Daily closing prices, either generated or read from a CSV file."""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

# Fewer closes leave a single return, which has no spread.
MIN_CLOSES = 3
SYNTHETIC_END = "2026-11-30"


class DataError(ValueError):
    """Price data that cannot be analysed."""


@dataclass(frozen=True)
class DataSource:
    kind: str
    description: str


@dataclass(frozen=True)
class PriceHistory:
    symbol: str
    closes: pd.Series

    def log_returns(self) -> pd.Series:
        return np.log(self.closes / self.closes.shift(1)).dropna()


@dataclass(frozen=True)
class MarketData:
    """Closes of several assets on the same dates."""

    closes: pd.DataFrame
    source: DataSource

    @property
    def symbols(self) -> list[str]:
        return list(self.closes.columns)

    def history(self, symbol: str) -> PriceHistory:
        if symbol not in self.closes:
            raise DataError(f"no prices for {symbol}")
        return PriceHistory(symbol, self.closes[symbol])

    def latest_prices(self) -> dict[str, float]:
        return {symbol: float(self.closes[symbol].iloc[-1]) for symbol in self.symbols}


def synthetic_market(seed: int, days: int = 365) -> MarketData:
    """Invented prices: a volatile asset, a token that follows it and a stablecoin."""
    if days < MIN_CLOSES:
        raise DataError(f"a series needs at least {MIN_CLOSES} days")
    rng = np.random.default_rng(seed)
    dates = pd.date_range(end=SYNTHETIC_END, periods=days, freq="D")
    # Student t draws give the fat tails a normal law lacks; the division restores unit variance.
    sol_moves = rng.standard_t(4, days) / np.sqrt(2) * 0.9 / np.sqrt(365)
    msol_moves = sol_moves + rng.normal(0, 0.05 / np.sqrt(365), days)
    usdc = 1 + rng.normal(0, 0.0005, days)
    usdc[-1] = 1.0
    closes = pd.DataFrame(
        {"SOL": _path(sol_moves, 150.0), "mSOL": _path(msol_moves, 180.0), "USDC": usdc},
        index=dates,
    )
    description = f"Invented prices generated with seed {seed}. They describe no market."
    return MarketData(closes, DataSource("synthetic", description))


def _path(log_moves: np.ndarray, last: float) -> np.ndarray:
    """A random walk rescaled to end at a chosen price, which leaves its returns untouched."""
    walk = np.exp(np.cumsum(log_moves))
    return walk * last / walk[-1]


def load_csv(path: Path, description: str, kind: str = "historical") -> MarketData:
    """Reads a `date` column followed by one column of closes per asset."""
    try:
        table = pd.read_csv(path, dtype=str)
        # Read apart because pandas renames a repeated column instead of reporting it.
        names = pd.read_csv(path, dtype=str, header=None, nrows=1).iloc[0]
    except (OSError, ValueError) as error:
        raise DataError(f"cannot read {path}: {error}") from error
    if names.duplicated().any():
        raise DataError("a column name appears twice")
    if "date" not in table:
        raise DataError("the first line needs a date column")
    if len(table.columns) < 2:
        raise DataError("the file needs at least one asset column")
    if len(table) < MIN_CLOSES:
        raise DataError(f"the file needs at least {MIN_CLOSES} days")
    prices = table.drop(columns="date")
    if prices.isna().any().any():
        raise DataError("a price is missing; fill or remove that day")
    try:
        closes = prices.astype(float)
        dates = pd.to_datetime(table["date"], format="%Y-%m-%d")
    except ValueError as error:
        raise DataError(f"prices must be numbers and dates YYYY-MM-DD: {error}") from error
    if not (np.isfinite(closes).all().all() and (closes > 0).all().all()):
        raise DataError("every price must be positive and finite")
    if not (dates.is_monotonic_increasing and dates.is_unique):
        raise DataError("dates must be strictly increasing")
    # Volatility and shock horizons count days; a few gaps pass, another frequency does not.
    if dates.diff().median() != pd.Timedelta(days=1):
        raise DataError("closes must be daily")
    closes.index = pd.DatetimeIndex(dates)
    return MarketData(closes, DataSource(kind, description))
