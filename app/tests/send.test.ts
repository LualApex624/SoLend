import { describe, expect, it, vi } from "vitest";

import { computeUnitLimit, send } from "../src/chain/send.ts";

const rpcSettings = vi.hoisted(() => [] as { getComputeUnitLimitFromEstimate?: unknown }[]);

vi.mock("@solana/kit-plugin-rpc", () => {
  const unchanged = () => (client: object) => client;
  return {
    rpcConnection: unchanged,
    rpcSubscriptionsConnection: unchanged,
    rpcTransactionPlanner: unchanged,
    rpcTransactionPlanSendingExecutor: (config: object) => {
      rpcSettings.push(config);
      return (client: object) => ({
        ...client,
        sendTransaction: () => Promise.resolve({ context: { signature: "sent" } }),
      });
    },
  };
});

// Measured on a local validator: a withdrawal simulated in the second of the last accrual
// used 25,393 units, and 34,430 once interest had to be computed.
describe("computeUnitLimit", () => {
  it("covers the interest accrual that the simulation skipped", () => {
    expect(computeUnitLimit(25_393)).toBeGreaterThan(34_430);
  });

  it("adds 15% rounded up and a fixed reserve", () => {
    expect(computeUnitLimit(25_393)).toBe(69_202);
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

describe("send", () => {
  it("sets the limit computed here on what it sends", async () => {
    const signature = await send({
      deployment: { rpcUrl: "http://127.0.0.1:8899", rpcSubscriptionsUrl: "ws://127.0.0.1:8900" } as never,
      signer: { address: "11111111111111111111111111111111" } as never,
      instructions: [],
      version: 0,
    });

    expect(signature).toBe("sent");
    expect(rpcSettings.at(-1)?.getComputeUnitLimitFromEstimate).toBe(computeUnitLimit);
  });
});
