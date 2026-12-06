import {
  createFailedToSendTransactionError,
  failedSingleTransactionPlanResult,
  SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED,
  SolanaError,
  type Signature,
} from "@solana/kit";
import { describe, expect, it, vi } from "vitest";

import { AppError } from "../src/appError.ts";
import { computeUnitLimit, followUnsettled, send } from "../src/chain/send.ts";

const rpcSettings = vi.hoisted(() => [] as { getComputeUnitLimitFromEstimate?: unknown }[]);
// What the next send does, and what the node answers about a signature afterwards.
const node = vi.hoisted(() => ({
  sending: undefined as undefined | (() => Promise<unknown>),
  statuses: [] as unknown[],
  asked: 0,
}));

vi.mock("../src/chain/rpc.ts", () => ({
  createRpc: () => ({
    getSignatureStatuses: () => ({
      send: () => {
        node.asked += 1;
        return Promise.resolve({ value: [node.statuses.shift() ?? null] });
      },
    }),
  }),
}));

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
        sendTransaction: () =>
          node.sending ? node.sending() : Promise.resolve({ context: { signature: "sent" } }),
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

const signature = "5".repeat(88) as Signature;
const sendOnce = () =>
  send({
    deployment: { rpcUrl: "http://127.0.0.1:8899", rpcSubscriptionsUrl: "ws://127.0.0.1:8900" } as never,
    signer: { address: "11111111111111111111111111111111" } as never,
    instructions: [],
    version: 0,
  });
const NO_WAIT = () => Promise.resolve();
const rpcAnswering = (...statuses: unknown[]) => {
  const queue = [...statuses];
  return {
    getSignatureStatuses: () => ({ send: () => Promise.resolve({ value: [queue.shift() ?? null] }) }),
  } as never;
};
const lostSocket = () =>
  createFailedToSendTransactionError(
    failedSingleTransactionPlanResult(
      { instructions: [] } as never,
      new Error("WebSocket failed to connect"),
      { signature },
    ),
  );

// A public node sometimes refuses the WebSocket that confirmations wait on, after it has
// accepted the transaction. On 2026-12-06 the app reported a failure for a deposit that
// had landed, and the user sent it a second time.
describe("followUnsettled", () => {
  it("returns as soon as the transaction is confirmed", async () => {
    const rpc = rpcAnswering(null, { confirmationStatus: "processed", err: null }, { confirmationStatus: "confirmed", err: null });

    expect(await followUnsettled(rpc, signature, NO_WAIT)).toBe("confirmed");
  });

  it("reports a transaction that was processed and refused", async () => {
    const rpc = rpcAnswering({ confirmationStatus: "confirmed", err: { InstructionError: [0, "Custom"] } });

    await expect(followUnsettled(rpc, signature, NO_WAIT)).rejects.toBeInstanceOf(AppError);
  });

  it("gives up on a transaction that never shows up", async () => {
    expect(await followUnsettled(rpcAnswering(), signature, NO_WAIT)).toBeNull();
  });
});

describe("send after a lost WebSocket", () => {
  it("returns the signature when the node says the transaction landed", async () => {
    node.sending = () => Promise.reject(lostSocket());
    node.statuses = [{ confirmationStatus: "confirmed", err: null }];

    expect(await sendOnce()).toBe(signature);
  });

  it("keeps the original failure when the transaction expired", async () => {
    const expired = createFailedToSendTransactionError(
      failedSingleTransactionPlanResult(
        { instructions: [] } as never,
        new SolanaError(SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED, { currentBlockHeight: 2n, lastValidBlockHeight: 1n }),
        { signature },
      ),
    );
    node.sending = () => Promise.reject(expired);
    node.asked = 0;

    await expect(sendOnce()).rejects.toBe(expired);
    expect(node.asked).toBe(0);
  });

  it("keeps the original failure when nothing was signed", async () => {
    const rejected = new Error("User rejected the request.");
    node.sending = () => Promise.reject(rejected);
    node.asked = 0;

    await expect(sendOnce()).rejects.toBe(rejected);
    expect(node.asked).toBe(0);
  });
});
