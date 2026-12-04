// The risk page: exposure computed from positions, and the report written by the engine.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { exposureAtDrops, type ExposedPosition } from "../src/math/exposure.ts";
import { parseProposals, parseRiskReport } from "../src/risk/report.ts";
import { asset, SOL, USDC } from "./fixtures.ts";

const bob = (debt: bigint): ExposedPosition => ({
  collateral: 100n * SOL,
  collateralAsset: asset(150n, 9),
  thresholdBps: 8_000,
  debt,
  debtAsset: asset(1n, 6),
});

describe("exposure ladder", () => {
  it("counts the positions each price fall would open to liquidation", () => {
    // Liquidation starts below 80.51 for the first and 112.50 for the second.
    const ladder = exposureAtDrops([bob(6_440_806_274n), bob(9_000n * USDC)], [10, 30, 50]);

    expect(ladder).toEqual([
      { dropPercent: 10, positions: 0, debtValue: 0n },
      { dropPercent: 30, positions: 1, debtValue: 9_000n * 10n ** 18n },
      { dropPercent: 50, positions: 2, debtValue: 15_440_806_274n * 10n ** 12n },
    ]);
  });
});

const published = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/risk/${name}`, import.meta.url), "utf8"));

describe("risk files", () => {
  it("reads the published report and proposals", () => {
    const report = parseRiskReport(published("risk-report.json"));

    expect(report.dataSource.kind).toBe("synthetic");
    expect(report.assets.map((entry) => entry.symbol)).toContain("SOL");
    expect(parseProposals(published("risk-proposal.json")).proposals.length).toBeGreaterThan(0);
  });

  it.each([null, {}, { version: 2 }])("refuses %o", (input) => {
    expect(() => parseRiskReport(input)).toThrow(/risk report/i);
  });

  it("refuses a grade it does not know", () => {
    const report = published("risk-report.json");
    report.assets[0].riskGrade = "mild";

    expect(() => parseRiskReport(report)).toThrow(/risk report/i);
  });
});
