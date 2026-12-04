"""Collateral parameters suggested from an estimated price shock."""

import math
from dataclasses import dataclass

import pandas as pd

from solend_risk import bounds
from solend_risk.data import PriceHistory
from solend_risk.metrics import DAYS_PER_YEAR, analyse

# Time a liquidation is assumed to need, and how rare a drop the buffer must absorb.
HORIZON_DAYS = 3
NORMAL_QUANTILE_99 = 2.326
EMPIRICAL_QUANTILE = 0.99
STEP_BPS = 100
MIN_LTV_GAP_BPS = 500
BONUS_BPS_BY_GRADE = {"low": 400, "medium": 500, "high": 700, "extreme": 1_000}
# Absorbs floating point noise before rounding to a step.
EPSILON = 1e-9


class ProposalError(ValueError):
    """Parameters the program would refuse."""


@dataclass(frozen=True)
class ParameterProposal:
    symbol: str
    ltv_bps: int
    liquidation_threshold_bps: int
    liquidation_bonus_bps: int
    rationale: str

    def validate(self) -> None:
        ltv = self.ltv_bps
        threshold = self.liquidation_threshold_bps
        bonus = self.liquidation_bonus_bps
        not_collateral = ltv == 0 and threshold == 0
        if not (
            0 <= ltv <= bounds.MAX_LTV_BPS
            and 0 <= threshold <= bounds.MAX_LIQUIDATION_THRESHOLD_BPS
            and 0 <= bonus <= bounds.MAX_LIQUIDATION_BONUS_BPS
            and (not_collateral or ltv < threshold)
        ):
            raise ProposalError(f"{self.symbol}: LTV {ltv}, threshold {threshold}, bonus {bonus}")
        if threshold * (bounds.BPS + bonus) >= bounds.BPS**2:
            raise ProposalError(f"{self.symbol}: threshold times (1 + bonus) reaches 100%")


def estimate_shock(closes: pd.Series, volatility: float) -> float:
    """The larger of a normal law drop and a drop actually observed over the horizon."""
    modelled = NORMAL_QUANTILE_99 * volatility * math.sqrt(HORIZON_DAYS / DAYS_PER_YEAR)
    losses = (1 - closes / closes.shift(HORIZON_DAYS)).dropna()
    observed = float(losses.quantile(EMPIRICAL_QUANTILE)) if len(losses) else 0.0
    return min(1.0, max(modelled, observed, 0.0))


def derive_parameters(symbol: str, shock: float, grade: str) -> ParameterProposal:
    """Picks a threshold that still covers debt plus bonus after the shock. Rounds down."""
    bonus = BONUS_BPS_BY_GRADE[grade]
    covered = (1 - shock) * bounds.BPS**2 / (bounds.BPS + bonus)
    threshold = math.floor(covered / STEP_BPS + EPSILON) * STEP_BPS
    threshold = min(threshold, bounds.MAX_LIQUIDATION_THRESHOLD_BPS)
    half_shock = shock * bounds.BPS / 2
    gap = max(MIN_LTV_GAP_BPS, math.ceil(half_shock / STEP_BPS - EPSILON) * STEP_BPS)
    summary = f"Grade {grade}, estimated {HORIZON_DAYS} day drop of {shock:.1%}."
    if threshold <= gap:
        return ParameterProposal(symbol, 0, 0, 0, f"{summary} Too risky to serve as collateral.")
    ltv = min(threshold - gap, bounds.MAX_LTV_BPS)
    return ParameterProposal(symbol, ltv, threshold, bonus, summary)


def propose(history: PriceHistory) -> ParameterProposal:
    metrics = analyse(history)
    shock = estimate_shock(history.closes, metrics.annualized_volatility)
    base = derive_parameters(history.symbol, shock, metrics.risk_grade)
    measured = (
        f"Annualized volatility {metrics.annualized_volatility:.0%}, "
        f"max drawdown {metrics.max_drawdown:.0%}."
    )
    return ParameterProposal(
        base.symbol,
        base.ltv_bps,
        base.liquidation_threshold_bps,
        base.liquidation_bonus_bps,
        f"{measured} {base.rationale}",
    )
