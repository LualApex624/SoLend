import {
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  SolanaError,
  type RpcTransport,
} from "@solana/kit";
import { describe, expect, it } from "vitest";

import { patient } from "../src/chain/rpc.ts";

const refusal = (statusCode: number, headers: Record<string, string> = {}) =>
  new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
    statusCode,
    message: "refused",
    headers: new Headers(headers),
  });

/** A node that fails with each error in turn, then answers. */
function node(...failures: unknown[]) {
  const waits: number[] = [];
  let asked = 0;
  const transport = (async () => {
    const failure = failures[asked];
    asked += 1;
    if (failure) throw failure;
    return "answer";
  }) as unknown as RpcTransport;
  const ask = (signal?: AbortSignal) =>
    patient(transport, async (ms) => void waits.push(ms))({ payload: {}, signal });
  return { ask, waits, asked: () => asked };
}

describe("a patient connection", () => {
  it("asks once when the node answers", async () => {
    const quiet = node();

    await expect(quiet.ask()).resolves.toBe("answer");
    expect(quiet.waits).toEqual([]);
  });

  it("asks again after a rate limit refusal, waiting longer each time", async () => {
    const busy = node(refusal(429), refusal(429), refusal(429));

    await expect(busy.ask()).resolves.toBe("answer");
    expect(busy.waits).toEqual([500, 1_000, 2_000]);
  });

  it("waits as long as the node asks, within ten seconds", async () => {
    const busy = node(refusal(429, { "retry-after": "3" }), refusal(429, { "retry-after": "600" }));

    await busy.ask();

    expect(busy.waits).toEqual([3_000, 10_000]);
  });

  it("gives up with the refusal itself after five new attempts", async () => {
    const closed = node(...Array.from({ length: 9 }, () => refusal(429)));

    await expect(closed.ask()).rejects.toMatchObject({ context: { statusCode: 429 } });
    expect(closed.asked()).toBe(6);
    // Longer than the ten second window the public nodes count requests in.
    expect(closed.waits.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThan(10_000);
  });

  it.each([refusal(500), new Error("connection reset")])(
    "does not repeat a request that may have been processed",
    async (failure) => {
      const broken = node(failure);

      await expect(broken.ask()).rejects.toBe(failure);
      expect(broken.asked()).toBe(1);
    },
  );

  it("stops when the caller gives up", async () => {
    const busy = node(refusal(429));

    await expect(busy.ask(AbortSignal.abort())).rejects.toMatchObject({ context: { statusCode: 429 } });
    expect(busy.asked()).toBe(1);
  });
});
