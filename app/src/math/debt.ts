// Mirror of `crates/solend-math/src/debt.rs`: debt is stored divided by the index.
import { min, mulDiv, WAD } from "./fixed.ts";

const SCALED_TIMES_INDEX = WAD * WAD;

export function scaledDebt(amount: bigint, borrowIndex: bigint): bigint {
  return mulDiv(amount * WAD, WAD, borrowIndex, "up");
}

export function debtAmount(scaled: bigint, borrowIndex: bigint): bigint {
  return mulDiv(scaled, borrowIndex, SCALED_TIMES_INDEX, "up");
}

export function repayment(scaled: bigint, offered: bigint, borrowIndex: bigint) {
  const owed = debtAmount(scaled, borrowIndex);
  if (offered >= owed) return { amount: owed, scaledReduction: scaled };
  const reduction = mulDiv(offered * WAD, WAD, borrowIndex, "down");
  return { amount: offered, scaledReduction: min(reduction, scaled) };
}

/** The pool may relax the minimum a borrower agreed to at their last borrow, never tighten it. */
export function minimumDebt(agreed: bigint, poolMinimum: bigint): bigint {
  return min(agreed, poolMinimum);
}
