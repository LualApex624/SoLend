"""Merges a reviewed proposal into the current pool configuration. Signs nothing."""

import copy
import math
from dataclasses import dataclass, replace

from solend_risk import bounds
from solend_risk.contracts import ContractError, validate
from solend_risk.proposal import ParameterProposal, ProposalError

FIELDS = {
    "ltvBps": "ltv_bps",
    "liquidationThresholdBps": "liquidation_threshold_bps",
    "liquidationBonusBps": "liquidation_bonus_bps",
}


class ApplyError(ValueError):
    """A change the program would refuse, named after its error."""


@dataclass(frozen=True)
class ApplyResult:
    config: dict
    # False when the threshold only moved part of the way.
    complete: bool
    changes: list[tuple[str, int, int]]
    # Positions with a health factor under this today fall below 1 under the new threshold.
    liquidatable_below: float | None


def apply_proposal(
    config: dict, proposal: ParameterProposal, now: int, step: bool = False
) -> ApplyResult:
    try:
        validate(config, "pool-config.schema.json")
    except ContractError as error:
        raise ApplyError(f"pool config refused: {error}") from error
    updated = copy.deepcopy(config)
    pool = next((p for p in updated["pools"] if p["symbol"] == proposal.symbol), None)
    if pool is None:
        raise ApplyError(f"the pool config has no pool named {proposal.symbol}")
    _check(proposal)
    target, complete = _next_threshold(pool, proposal, now, step)
    merged = replace(proposal, liquidation_threshold_bps=target)
    if not complete and proposal.liquidation_threshold_bps == 0:
        # Existing positions are still liquidatable on the way down and need their bonus.
        merged = replace(merged, liquidation_bonus_bps=pool["liquidationBonusBps"])
    _check(merged)
    changes = [(key, pool[key], getattr(merged, name)) for key, name in FIELDS.items()]
    current = pool["liquidationThresholdBps"]
    pool.update({key: after for key, _, after in changes})
    reach = None
    if target < current:
        # Dates this file only; the program keeps its own clock, started when it is signed.
        pool["lastThresholdDecreaseAt"] = now
        reach = current / target if target else math.inf
    return ApplyResult(updated, complete, changes, reach)


def _check(proposal: ParameterProposal) -> None:
    try:
        proposal.validate()
    except ProposalError as error:
        raise ApplyError(f"InvalidRiskConfig: {error}") from error


def _next_threshold(
    pool: dict, proposal: ParameterProposal, now: int, step: bool
) -> tuple[int, bool]:
    current = pool["liquidationThresholdBps"]
    target = proposal.liquidation_threshold_bps
    if target >= current:
        return target, True
    last = pool.get("lastThresholdDecreaseAt", 0)
    if now - last < bounds.THRESHOLD_COOLDOWN_SECS:
        wait = bounds.THRESHOLD_COOLDOWN_SECS - (now - last)
        raise ApplyError(f"ThresholdCooldownActive: wait {wait} more seconds")
    if current - target <= bounds.MAX_THRESHOLD_DECREASE_BPS:
        return target, True
    if not step:
        raise ApplyError(
            f"ThresholdDecreaseTooLarge: {current} to {target} bps exceeds "
            f"{bounds.MAX_THRESHOLD_DECREASE_BPS} bps per update; use --step"
        )
    return current - bounds.MAX_THRESHOLD_DECREASE_BPS, False
