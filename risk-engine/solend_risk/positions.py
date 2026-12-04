"""Borrow positions exported from the chain, read only."""

from dataclasses import dataclass
from pathlib import Path

from solend_risk.bounds import BPS
from solend_risk.contracts import ContractError, read_json


class SnapshotError(ValueError):
    """A snapshot that cannot be evaluated."""


@dataclass(frozen=True)
class PositionSnapshot:
    owner: str
    collateral_symbol: str
    collateral_amount: float
    debt_symbol: str
    debt_amount: float
    liquidation_threshold: float
    liquidation_bonus: float

    def values(self, prices: dict[str, float]) -> tuple[float, float]:
        """Dollar value of the collateral and of the debt."""
        for symbol in (self.collateral_symbol, self.debt_symbol):
            if symbol not in prices:
                raise SnapshotError(f"no price for {symbol}")
        return (
            self.collateral_amount * prices[self.collateral_symbol],
            self.debt_amount * prices[self.debt_symbol],
        )

    def health_factor(self, prices: dict[str, float]) -> float | None:
        collateral, debt = self.values(prices)
        if debt == 0:
            return None
        return collateral * self.liquidation_threshold / debt


def load_snapshot(path: Path) -> list[PositionSnapshot]:
    try:
        document = read_json(path, "positions-snapshot.schema.json")
    except ContractError as error:
        raise SnapshotError(f"positions snapshot refused: {error}") from error
    return [
        PositionSnapshot(
            owner=entry["owner"],
            collateral_symbol=entry["collateralSymbol"],
            collateral_amount=float(entry["collateralAmount"]),
            debt_symbol=entry["debtSymbol"],
            debt_amount=float(entry["debtAmount"]),
            liquidation_threshold=entry["liquidationThresholdBps"] / BPS,
            liquidation_bonus=entry["liquidationBonusBps"] / BPS,
        )
        for entry in document["positions"]
    ]
