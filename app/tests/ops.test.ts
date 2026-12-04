// The command line tools of the operator: what they export, what they would change, and
// what they demand before signing.
import { getAddressDecoder, getBase58Decoder } from "@solana/kit";
import { describe, expect, it, vi } from "vitest";

import { confirmed, parseKeypair } from "../scripts/ops/guard.ts";
import { poolConfigOf, positionsOf } from "../scripts/ops/exports.ts";
import { blockedBy, planPause } from "../scripts/ops/pause.ts";
import { planRiskUpdates } from "../scripts/ops/risk.ts";
import { execute } from "../scripts/ops/run.ts";
import type { MarketPool, MarketSnapshot } from "../src/chain/market.ts";
import type { BorrowRecord } from "../src/chain/positions.ts";
import { scaledDebt } from "../src/math/debt.ts";
import { WAD } from "../src/math/fixed.ts";
import { DAY, SOL, solPool, START, USDC, usdcPool } from "./fixtures.ts";

const addressOf = (byte: number) => getAddressDecoder().decode(new Uint8Array(32).fill(byte));

function marketPool(
  byte: number,
  symbol: string,
  riskSymbol: string,
  data: ReturnType<typeof solPool>,
  lastThresholdDecreaseTs = 0n,
): MarketPool {
  return {
    config: { symbol, riskSymbol, name: symbol, pool: addressOf(byte), priceAccount: addressOf(byte + 1) },
    address: addressOf(byte),
    data: {
      ...data,
      risk: { ...data.risk, maxPriceAgeSecs: 60, maxConfidenceBps: 200 },
      lastThresholdDecreaseTs,
    },
  } as unknown as MarketPool;
}

const market: MarketSnapshot = {
  now: START + 180n * DAY,
  address: addressOf(9),
  data: {} as MarketSnapshot["data"],
  pools: [
    marketPool(1, "tSOL", "SOL", solPool(), 1_700_000_000n),
    marketPool(3, "tUSDC", "USDC", usdcPool()),
  ],
};

describe("pool configuration export", () => {
  it("writes the on chain parameters in the shape of the contract", () => {
    expect(poolConfigOf(market).pools[0]).toEqual({
      symbol: "SOL",
      ltvBps: 7000,
      liquidationThresholdBps: 8000,
      liquidationBonusBps: 500,
      supplyCap: "100000000000000",
      collateralCap: "100000000000000",
      borrowCap: "50000000000000",
      minBorrow: "100000000",
      maxPriceAgeSecs: 60,
      maxConfidenceBps: 200,
      // The cooldown of the program, so that apply counts from the real change.
      lastThresholdDecreaseAt: 1700000000,
    });
    expect(poolConfigOf(market).version).toBe(1);
  });
});

describe("positions export", () => {
  const owing = scaledDebt(8_000n * USDC, WAD);
  const position = (collateralAmount: bigint, scaledDebt: bigint): BorrowRecord => ({
    address: addressOf(7),
    owner: addressOf(8),
    collateralPool: addressOf(1),
    debtPool: addressOf(3),
    collateralAmount,
    scaledDebt,
    agreedMinBorrow: 0n,
    exists: true,
  });
  const lent = {
    ...market,
    pools: [
      market.pools[0]!,
      marketPool(3, "tUSDC", "USDC", usdcPool({ cash: 2_000n * USDC, totalScaledDebt: owing })),
    ],
  };

  it("lists debts in token units with the interest owed at the time of the read", () => {
    const [entry, ...rest] = positionsOf(lent, [position(100n * SOL, owing)]).positions;

    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      owner: addressOf(8),
      collateralSymbol: "SOL",
      collateralAmount: 100,
      debtSymbol: "USDC",
      liquidationThresholdBps: 8000,
      liquidationBonusBps: 500,
    });
    // 8 000 borrowed at 80% utilization, 10% a year, for 180 days.
    expect(entry!.debtAmount).toBeCloseTo(8_394.52, 2);
  });

  it("leaves out positions without debt", () => {
    expect(positionsOf(lent, [position(100n * SOL, 0n)]).positions).toEqual([]);
  });

  it("dates the snapshot with the clock of the chain", () => {
    expect(positionsOf(lent, []).takenAt).toBe(new Date(Number(lent.now) * 1000).toISOString());
  });
});

describe("risk update plan", () => {
  const current = () => poolConfigOf(market);

  it("has nothing to do when the file matches the chain", () => {
    expect(planRiskUpdates(market, current())).toEqual([]);
  });

  it("lists every parameter that would change, and sends all of them together", () => {
    const wanted = current();
    Object.assign(wanted.pools[0]!, { ltvBps: 6700, liquidationThresholdBps: 7700, supplyCap: "5" });

    const [update, ...rest] = planRiskUpdates(market, wanted);

    expect(rest).toEqual([]);
    expect(update!.symbol).toBe("SOL");
    expect(update!.changes).toEqual([
      ["ltvBps", "7000", "6700"],
      ["liquidationThresholdBps", "8000", "7700"],
      ["supplyCap", "100000000000000", "5"],
    ]);
    expect(update!.risk).toMatchObject({ ltvBps: 6700, supplyCap: 5n, minBorrow: 100_000_000n });
  });

  it.each([
    ["a pool the market does not have", { symbol: "BTC" }, /no pool named BTC/],
    ["a missing field", { ltvBps: undefined }, /ltvBps/],
    ["a fraction", { maxConfidenceBps: 200.5 }, /maxConfidenceBps/],
    ["an amount written as a number", { minBorrow: 5 }, /minBorrow/],
    ["an amount beyond 64 bits", { borrowCap: "18446744073709551616" }, /borrowCap/],
    ["a ratio beyond 16 bits", { ltvBps: 65_536 }, /ltvBps/],
  ])("refuses %s", (_label, change, message) => {
    const wanted = current();
    Object.assign(wanted.pools[0]!, change);

    expect(() => planRiskUpdates(market, wanted)).toThrow(message);
  });
});

describe("pause plan", () => {
  const paused = {
    ...market,
    pools: [marketPool(1, "tSOL", "SOL", solPool({ paused: 4 })), market.pools[1]!],
  };
  const after = (changes: ReturnType<typeof planPause>) =>
    changes.map((change) => [change.symbol, change.after]);

  it("blocks new risk in every pool unless one is named", () => {
    expect(after(planPause(market, { block: "all" }))).toEqual([
      ["tSOL", 7],
      ["tUSDC", 7],
    ]);
  });

  it("replaces the flags of the named pool", () => {
    const [change, ...rest] = planPause(paused, { block: "deposit,collateral", pool: "tSOL" });

    expect(rest).toEqual([]);
    expect(change).toMatchObject({ symbol: "tSOL", before: 4, after: 3 });
  });

  it("resumes with none, and leaves out the pools already there", () => {
    expect(after(planPause(paused, { block: "none" }))).toEqual([["tSOL", 0]]);
    expect(planPause(market, { block: "none" })).toEqual([]);
  });

  it.each(["", "withdraw", "none,borrow", "borrow,"])("refuses to block %o", (block) => {
    expect(() => planPause(market, { block })).toThrow(/deposit, collateral, borrow/);
  });

  it("refuses a pool the market does not have", () => {
    expect(() => planPause(market, { block: "all", pool: "BTC" })).toThrow(/no pool named BTC/);
  });

  it("names what is blocked", () => {
    expect(blockedBy(0)).toBe("nothing");
    expect(blockedBy(5)).toBe("deposit, borrow");
  });
});

describe("before signing", () => {
  it("reads a keypair file as the Solana CLI writes it", () => {
    const bytes = Array.from({ length: 64 }, (_, index) => index);

    expect(parseKeypair(JSON.stringify(bytes))).toEqual(new Uint8Array(bytes));
  });

  it.each([
    "",
    "[1,2,3]",
    JSON.stringify(Array(64).fill(256)),
    JSON.stringify(getBase58Decoder().decode(new Uint8Array(64).fill(7))),
  ])("refuses another content without repeating it", (content) => {
    let message = "";
    try {
      parseKeypair(content);
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toBe("The keypair file must hold a list of 64 bytes.");
  });

  it("accepts only the name of the cluster as a confirmation", () => {
    expect(confirmed("devnet", "devnet")).toBe(true);
    expect(confirmed(" devnet\n", "devnet")).toBe(true);
    for (const answer of ["", "y", "yes", "localnet", "DEVNET"]) {
      expect(confirmed(answer, "devnet")).toBe(false);
    }
  });
});

describe("running the steps of a command", () => {
  const steps = [
    { label: "First", instructions: [] },
    { label: "Second", instructions: [] },
  ];
  function run(options: { send: boolean; agrees?: boolean; failing?: boolean }) {
    const chain = {
      simulate: vi.fn(async () => {
        if (options.failing) throw new Error("refused");
        return { computeUnits: 1_000 };
      }),
      send: vi.fn(async () => "signature"),
    };
    const confirm = vi.fn(async () => options.agrees ?? false);
    const lines: string[] = [];
    const done = execute({
      deployment: { cluster: "devnet", rpcUrl: "https://node.example/?key=hidden" } as never,
      rpc: {} as never,
      signer: { address: addressOf(5) } as never,
      steps,
      send: options.send,
      independent: true,
      confirm,
      log: (line) => lines.push(line),
      chain,
    });
    return { done, chain, confirm, lines };
  }

  it("signs nothing unless sending was asked for", async () => {
    const { done, chain, confirm, lines } = run({ send: false });

    await expect(done).resolves.toEqual([]);
    expect(chain.simulate).toHaveBeenCalledTimes(2);
    expect(confirm).not.toHaveBeenCalled();
    expect(chain.send).not.toHaveBeenCalled();
    expect(lines.at(-1)).toBe("Dry run: nothing was signed or sent.");
    // An RPC address often carries a personal key.
    expect(lines.join("\n")).toContain("node.example");
    expect(lines.join("\n")).not.toContain("hidden");
  });

  it("signs nothing without the confirmation of a person", async () => {
    const { done, chain, confirm } = run({ send: true, agrees: false });

    await expect(done).resolves.toEqual([]);
    expect(confirm).toHaveBeenCalledWith("devnet");
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("does not ask to confirm what the simulation refuses", async () => {
    const { done, chain, confirm } = run({ send: true, agrees: true, failing: true });

    await expect(done).rejects.toThrow("refused");
    expect(confirm).not.toHaveBeenCalled();
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("sends the steps in order once confirmed", async () => {
    const { done, chain } = run({ send: true, agrees: true });

    await expect(done).resolves.toEqual(["signature", "signature"]);
    expect(chain.send).toHaveBeenCalledTimes(2);
  });
});
