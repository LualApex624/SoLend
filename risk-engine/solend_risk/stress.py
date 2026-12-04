"""What a price shock would do to the positions of a snapshot."""

import math
from dataclasses import dataclass

from solend_risk.data import MarketData
from solend_risk.metrics import beta
from solend_risk.positions import PositionSnapshot

LADDER_PERCENTS = range(10, 100, 10)


@dataclass(frozen=True)
class StressScenario:
    """Relative price moves: -0.3 means a fall of 30%. Unlisted assets do not move."""

    name: str
    shocks: dict[str, float]

    def __post_init__(self) -> None:
        for symbol, shock in self.shocks.items():
            if not math.isfinite(shock) or shock < -1:
                raise ValueError(f"impossible shock for {symbol}: {shock}")

    def apply(self, prices: dict[str, float]) -> dict[str, float]:
        return {
            symbol: price * (1 + self.shocks.get(symbol, 0)) for symbol, price in prices.items()
        }


@dataclass(frozen=True)
class StressResult:
    scenario: str
    shocks: dict[str, float]
    liquidatable_positions: int
    debt_at_risk_usd: float
    bad_debt_usd: float


def run_scenario(
    scenario: StressScenario, positions: list[PositionSnapshot], prices: dict[str, float]
) -> StressResult:
    shocked = scenario.apply(prices)
    liquidatable = 0
    exposed = 0.0
    lost = 0.0
    for position in positions:
        health = position.health_factor(shocked)
        if health is None or health >= 1:
            continue
        collateral, debt = position.values(shocked)
        liquidatable += 1
        exposed += debt
        # Seizing every token repays at most the collateral value without the bonus.
        lost += max(0.0, debt - collateral / (1 + position.liquidation_bonus))
    return StressResult(scenario.name, scenario.shocks, liquidatable, exposed, lost)


def price_drop_ladder(symbol: str) -> list[StressScenario]:
    return [
        StressScenario(f"{symbol} down {percent}%", {symbol: -percent / 100})
        for percent in LADDER_PERCENTS
    ]


def correlated_scenario(market: MarketData, driver: str, shock: float) -> StressScenario:
    """Moves every other asset by its past sensitivity to the driver."""
    reference = market.history(driver).closes
    shocks = {
        symbol: max(-1.0, beta(market.history(symbol).closes, reference) * shock)
        for symbol in market.symbols
        if symbol != driver
    }
    direction = "down" if shock < 0 else "up"
    name = f"{driver} {direction} {abs(shock):.0%} with correlated moves"
    return StressScenario(name, {driver: shock, **shocks})
