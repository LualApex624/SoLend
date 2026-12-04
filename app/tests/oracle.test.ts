// The same refusals as `programs/solend/src/oracle.rs`, explained before signing.
import { describe, expect, it } from "vitest";

import { checkQuote, type OracleQuote, type OracleRules } from "../src/math/oracle.ts";

const rules: OracleRules = { maxPriceAgeSecs: 60, maxConfidenceBps: 200 };
const quote = (overrides: Partial<OracleQuote> = {}): OracleQuote => ({
  price: 15_000_000_000n,
  confidence: 15_000_000n,
  exponent: -8,
  publishTime: 1_000n,
  fullyVerified: true,
  ...overrides,
});

describe("oracle quote", () => {
  it("accepts a price up to its maximum age", () => {
    expect(checkQuote(quote(), rules, 1_060n)).toBe("ok");
    expect(checkQuote(quote(), rules, 1_061n)).toBe("stale");
  });

  it("accepts a confidence up to the limit", () => {
    expect(checkQuote(quote({ confidence: 300_000_000n }), rules, 1_000n)).toBe("ok");
    expect(checkQuote(quote({ confidence: 300_000_001n }), rules, 1_000n)).toBe("uncertain");
  });

  it.each([{ price: 0n }, { price: -1n }, { exponent: -19 }, { exponent: 13 }])(
    "rejects an unusable quote %o",
    (overrides) => {
      expect(checkQuote(quote(overrides), rules, 1_000n)).toBe("invalid");
    },
  );

  it("rejects a partially verified update", () => {
    expect(checkQuote(quote({ fullyVerified: false }), rules, 1_000n)).toBe("unverified");
  });
});
