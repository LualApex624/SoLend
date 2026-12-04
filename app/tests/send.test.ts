import { describe, expect, it } from "vitest";

import { computeUnitLimit } from "../src/chain/send.ts";

// Measured on a local validator: a withdrawal simulated in the second of the last accrual
// used 25,393 units, and 34,430 once interest had to be computed.
describe("computeUnitLimit", () => {
  it("covers the interest accrual that the simulation skipped", () => {
    expect(computeUnitLimit(25_393)).toBeGreaterThan(34_430);
  });

  it("covers two pools accruing, as a liquidation does", () => {
    for (const estimate of [20_000, 60_000, 300_000]) {
      expect(computeUnitLimit(estimate) - estimate).toBeGreaterThan(2 * 9_100);
    }
  });

  it("stays under the network maximum", () => {
    expect(computeUnitLimit(1_390_000)).toBe(1_400_000);
  });
});
