import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { largestOffer, U64_MAX, type Quote } from "./largest-offer.ts";

// Enough for a bisection over 64 bits, far too few for a step by step search.
const MOST_QUOTES = 70;

/** Wraps a quote function and records every offer it is asked about. */
function recorded(answer: (maxRepay: bigint) => Quote) {
  const calls: bigint[] = [];
  const quote = (maxRepay: bigint): Quote => {
    calls.push(maxRepay);
    // Stops a linear search at once instead of letting it run for hours.
    if (calls.length > 100) throw new Error("more than 100 quotes: search faster");
    return answer(maxRepay);
  };
  return { quote, calls };
}

/** Every offer above `ceiling` leaves a crumb. */
function crumbAbove(ceiling: bigint) {
  return recorded((maxRepay) => {
    if (maxRepay > ceiling) return { status: "crumb" };
    return maxRepay === 0n ? { status: "nothing" } : { status: "ready", repay: maxRepay };
  });
}

// A reduced liquidation: 205 USDC of debt, SOL at 100 dollars, a 95% threshold, a 5%
// bonus and a minimum debt of 100 USDC. Amounts are base units, collateral in lamports.
const DEBT = 205_000_000n;
const MINIMUM = 100_000_000n;

function position(collateral: bigint) {
  // Debt that an amount of collateral buys once the bonus is deducted, rounded up.
  const bought = (lamports: bigint) => (lamports * 10n + 104n) / 105n;
  return recorded((maxRepay) => {
    // With a 95% threshold, the health factor is at least 0.95 when the collateral is
    // worth the debt: only half of it may then be repaid.
    const allowed = collateral / 10n >= DEBT ? DEBT / 2n : DEBT;
    let repay = maxRepay < allowed ? maxRepay : allowed;
    let seize = (repay * 105n) / 10n;
    if (seize > collateral) {
      seize = collateral;
      repay = repay < bought(collateral) ? repay : bought(collateral);
    }
    if (repay === 0n || seize === 0n) return { status: "nothing" };
    if (seize < collateral && repay < DEBT) {
      if (DEBT - repay < MINIMUM) return { status: "dust" };
      if (bought(collateral - seize) < MINIMUM) return { status: "crumb" };
    }
    return { status: "ready", repay };
  });
}

describe("when asking for everything is accepted", () => {
  it("asks for everything and searches nothing", () => {
    const { quote, calls } = position(2_000_000_000n);

    assert.deepEqual(largestOffer(DEBT, quote), {
      maxRepay: U64_MAX,
      quote: { status: "ready", repay: 190_476_191n },
    });
    assert.deepEqual(calls, [U64_MAX]);
  });

  it("returns any answer other than a crumb as it is", () => {
    for (const status of ["healthy", "nothing", "dust"] as const) {
      const { quote, calls } = recorded(() => ({ status }));

      assert.deepEqual(largestOffer(DEBT, quote), { maxRepay: U64_MAX, quote: { status } });
      assert.equal(calls.length, 1, status);
    }
  });
});

describe("when asking for everything leaves a crumb", () => {
  it("finds the offer of the position near the minimum", () => {
    const { quote } = position(2_055_000_000n);

    // The exact ceiling is 95.714286 USDC, half a percent of it is 0.478571.
    assert.deepEqual(largestOffer(DEBT, quote), {
      maxRepay: 95_235_715n,
      quote: { status: "ready", repay: 95_235_715n },
    });
  });

  it("takes the margin, rounded down, off the exact ceiling", () => {
    const cases: [bigint, bigint][] = [
      [1n, 1n],
      [199n, 199n],
      [200n, 199n],
      [10_000n, 9_950n],
      [123_456_789n, 122_839_506n],
    ];
    for (const [ceiling, expected] of cases) {
      const { quote } = crumbAbove(ceiling);

      assert.deepEqual(
        largestOffer(2n * ceiling + 10n, quote),
        { maxRepay: expected, quote: { status: "ready", repay: expected } },
        `ceiling ${ceiling}`,
      );
    }
  });

  it("finds a ceiling one unit under the debt", () => {
    const { quote } = crumbAbove(999_999n);

    assert.equal(largestOffer(1_000_000n, quote).maxRepay, 995_000n);
  });

  it("offers nothing when any positive offer leaves a crumb", () => {
    const { quote } = crumbAbove(0n);

    assert.deepEqual(largestOffer(1_000_000n, quote), {
      maxRepay: 0n,
      quote: { status: "nothing" },
    });
  });

  it("keeps every unit of a very large debt", () => {
    const ceiling = 12_345_678_901_234_567_891n;
    const { quote } = crumbAbove(ceiling);

    assert.equal(largestOffer(U64_MAX - 1n, quote).maxRepay, 12_283_950_506_728_395_052n);
  });

  it("needs few quotes, even on a very large debt", () => {
    for (const ceiling of [1n, 2n ** 40n, U64_MAX - 2n]) {
      const { quote, calls } = crumbAbove(ceiling);

      largestOffer(U64_MAX - 1n, quote);

      assert.ok(calls.length <= MOST_QUOTES, `${calls.length} quotes for ceiling ${ceiling}`);
    }
  });

  it("starts by asking for everything, then never offers more than the debt", () => {
    const { quote, calls } = crumbAbove(600_000n);

    largestOffer(1_000_000n, quote);

    assert.equal(calls[0], U64_MAX);
    assert.ok(calls.length > 1);
    assert.ok(calls.slice(1).every((offer) => offer >= 0n && offer <= 1_000_000n));
  });
});
