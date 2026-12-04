"""Indicators measured on past prices. They describe the past and forecast nothing."""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from solend_risk.data import DataError, PriceHistory

# Crypto markets trade every day of the year.
DAYS_PER_YEAR = 365
# Values at which each half of the risk score saturates.
VOLATILITY_CEILING = 1.5
DRAWDOWN_CEILING = 0.8


@dataclass(frozen=True)
class AssetMetrics:
    symbol: str
    annualized_volatility: float
    max_drawdown: float
    risk_score: float
    risk_grade: str


def annualized_volatility(closes: pd.Series) -> float:
    returns = PriceHistory("", closes).log_returns()
    if len(returns) < 2:
        raise DataError("volatility needs at least three closes")
    return float(returns.std(ddof=1) * np.sqrt(DAYS_PER_YEAR))


def drawdowns(closes: pd.Series) -> pd.Series:
    """Distance of each close below the highest close seen so far."""
    return 1 - closes / closes.cummax()


def max_drawdown(closes: pd.Series) -> float:
    return float(drawdowns(closes).max())


def correlation_matrix(closes: pd.DataFrame) -> tuple[list[str], list[list[float]]]:
    returns = np.log(closes / closes.shift(1)).dropna()
    symbols = list(closes.columns)

    def pair(first: str, second: str) -> float:
        if first == second:
            return 1.0
        # Correlation is undefined for a price that never moves.
        if returns[first].std() == 0 or returns[second].std() == 0:
            return 0.0
        return float(np.clip(returns[first].corr(returns[second]), -1, 1))

    return symbols, [[pair(row, column) for column in symbols] for row in symbols]


def beta(asset: pd.Series, driver: pd.Series) -> float:
    """Average move of the asset when the driver moves by one."""
    moves = PriceHistory("", asset).log_returns()
    reference = PriceHistory("", driver).log_returns()
    variance = reference.var(ddof=1)
    if variance == 0:
        return 0.0
    return float(moves.cov(reference) / variance)


def risk_score(volatility: float, drawdown: float) -> float:
    """A transparent heuristic from 0 to 100, not a calibrated probability."""
    volatility_part = min(volatility / VOLATILITY_CEILING, 1.0)
    drawdown_part = min(drawdown / DRAWDOWN_CEILING, 1.0)
    return 50.0 * (volatility_part + drawdown_part)


def risk_grade(score: float) -> str:
    if score < 20:
        return "low"
    if score < 45:
        return "medium"
    if score < 70:
        return "high"
    return "extreme"


def analyse(history: PriceHistory) -> AssetMetrics:
    volatility = annualized_volatility(history.closes)
    drawdown = max_drawdown(history.closes)
    score = risk_score(volatility, drawdown)
    return AssetMetrics(history.symbol, volatility, drawdown, score, risk_grade(score))
