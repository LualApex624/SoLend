import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCRUAL_RESERVE,
  chooseComputeUnitLimit,
  MAX_COMPUTE_UNITS,
} from "./compute-unit-limit.ts";

// Measured on a local validator for one withdrawal.
const SIMULATED_WITHOUT_ACCRUAL = 25_393;
const EXECUTED_WITH_ACCRUAL = 34_430;
// What computing the interest of one pool adds, rounded up.
const ONE_ACCRUAL = 9_100;

describe("the limit", () => {
  it("adds the margin and the reserve", () => {
    assert.equal(chooseComputeUnitLimit(20_000), 63_000);
    assert.equal(chooseComputeUnitLimit(60_000), 109_000);
    assert.equal(chooseComputeUnitLimit(300_000), 385_000);
  });

  it("rounds the margin up to a whole unit", () => {
    assert.equal(chooseComputeUnitLimit(1), 40_002);
    assert.equal(chooseComputeUnitLimit(101), 40_117);
    assert.equal(chooseComputeUnitLimit(SIMULATED_WITHOUT_ACCRUAL), 69_202);
  });

  it("covers the withdrawal whose simulation skipped the interest", () => {
    assert.ok(chooseComputeUnitLimit(SIMULATED_WITHOUT_ACCRUAL) > EXECUTED_WITH_ACCRUAL);
  });

  it("covers two pools accruing, even on a very cheap transaction", () => {
    for (const estimate of [1, 1_000, 20_000]) {
      assert.ok(chooseComputeUnitLimit(estimate) - estimate > 2 * ONE_ACCRUAL, `${estimate}`);
    }
  });

  it("reaches the network maximum exactly where expected", () => {
    assert.equal(chooseComputeUnitLimit(1_182_607), 1_399_999);
    assert.equal(chooseComputeUnitLimit(1_182_608), MAX_COMPUTE_UNITS);
  });

  it("never exceeds the network maximum", () => {
    for (const estimate of [1_182_609, 1_390_000, MAX_COMPUTE_UNITS, 5_000_000]) {
      assert.equal(chooseComputeUnitLimit(estimate), MAX_COMPUTE_UNITS, `${estimate}`);
    }
  });

  it("is a whole number that never shrinks as the estimate grows", () => {
    let previous = ACCRUAL_RESERVE;
    for (let estimate = 1; estimate <= MAX_COMPUTE_UNITS; estimate += 997) {
      const limit = chooseComputeUnitLimit(estimate);
      assert.ok(Number.isInteger(limit), `${estimate}`);
      assert.ok(limit >= previous && limit >= estimate, `${estimate}`);
      previous = limit;
    }
  });
});

describe("unusable estimates", () => {
  it("refuses zero and negative values", () => {
    assert.throws(() => chooseComputeUnitLimit(0), RangeError);
    assert.throws(() => chooseComputeUnitLimit(-25_393), RangeError);
  });

  it("refuses what is not an integer", () => {
    for (const estimate of [25_393.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => chooseComputeUnitLimit(estimate), RangeError, `${estimate}`);
    }
  });
});
