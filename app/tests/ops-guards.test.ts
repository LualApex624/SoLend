// What keeps the operator's commands from doing something nobody asked for.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import {
  createFailedToSendTransactionError,
  failedSingleTransactionPlanResult,
  getAddressDecoder,
  getBase64Decoder,
  type Signature,
  type TransactionMessage,
  type TransactionMessageWithFeePayer,
} from "@solana/kit";
import { describe, expect, it, vi } from "vitest";

import { askAtTerminal, checkedRpc, chooseSigner, parseCluster } from "../scripts/ops/guard.ts";
import { planPause } from "../scripts/ops/pause.ts";
import { parseInterval, republish } from "../scripts/ops/prices.ts";
import { poolConfigOf } from "../scripts/ops/exports.ts";
import { planRiskUpdates } from "../scripts/ops/risk.ts";
import { execute } from "../scripts/ops/run.ts";
import type { MarketSnapshot } from "../src/chain/market.ts";
import { fetchBorrowRecords } from "../src/chain/positions.ts";
import { getBorrowPositionEncoder } from "../src/generated/solend/index.ts";
import { minimumDebt } from "../src/math/debt.ts";
import { solPool, START } from "./fixtures.ts";

const addressOf = (byte: number) => getAddressDecoder().decode(new Uint8Array(32).fill(byte));

const market = {
  now: START,
  address: addressOf(9),
  pools: [
    {
      config: { symbol: "tSOL", riskSymbol: "SOL" },
      address: addressOf(1),
      data: { ...solPool({ paused: 7 }), lastThresholdDecreaseTs: 0n },
    },
  ],
} as unknown as MarketSnapshot;

describe("a pool named on the command line", () => {
  it("is never read as every pool when the name is empty", () => {
    // An unset shell variable must not resume the whole market.
    expect(() => planPause(market, { block: "none", pool: "" })).toThrow(/no pool named/);
  });
});

describe("a pool configuration file", () => {
  it.each([undefined, 2])("is refused with version %s", (version) => {
    const file = { ...poolConfigOf(market), version };

    expect(() => planRiskUpdates(market, file)).toThrow(/version 1/);
  });

  it("is refused when it lists a pool twice", () => {
    const file = poolConfigOf(market);
    file.pools.push({ ...file.pools[0]!, ltvBps: 1 });

    expect(() => planRiskUpdates(market, file)).toThrow(/SOL more than once/);
  });
});

describe("the interval between two price refreshes", () => {
  it.each(["30", "120", "240"])("accepts %s seconds", (value) => {
    expect(parseInterval(value)).toBe(Number(value));
  });

  // Longer than the pools accept leaves them stale, and a huge delay makes Node fire at once.
  it.each(["29", "241", "3000000", "1.5e9", "Infinity", "soon", "", "60.5"])("refuses %o", (value) => {
    expect(() => parseInterval(value)).toThrow(/from 30 to 240 seconds/);
  });
});

describe("the price refresh loop", () => {
  it("survives a refresh that fails, and says so", async () => {
    const wait = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error("end of test"));
    const refresh = vi.fn().mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValue(undefined);
    const report = vi.fn();

    await expect(republish({ wait, refresh, report })).rejects.toThrow("end of test");

    expect(refresh).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledExactlyOnceWith(
      "Price refresh failed: The network node did not answer. Check the RPC address and try again.",
    );
  });
});

describe("who signs", () => {
  it("never sends on behalf of a mere address", async () => {
    await expect(chooseSigner({ authority: addressOf(5), send: true })).rejects.toThrow(
      "--send needs --keypair.",
    );
  });

  it("rehearses for an address without reading any key", async () => {
    await expect(chooseSigner({ authority: addressOf(5), send: false })).resolves.toMatchObject({
      address: addressOf(5),
    });
  });

  it.each([undefined, "not-an-address"])("refuses the authority %s", async (authority) => {
    await expect(chooseSigner({ authority, send: false })).rejects.toThrow(/--authority/);
  });

  it("takes only a terminal for a person", async () => {
    expect(process.stdin.isTTY).toBeFalsy();
    await expect(askAtTerminal("devnet")).rejects.toThrow("Sending needs a person at a terminal.");
  });
});

describe("the network", () => {
  it("knows two clusters", () => {
    expect(parseCluster("devnet")).toBe("devnet");
    expect(parseCluster("localnet")).toBe("localnet");
    expect(() => parseCluster("mainnet-beta")).toThrow(/devnet or localnet/);
  });

  it("is asked for its genesis hash before anything else", async () => {
    // A node on this machine that answers as mainnet would.
    const server = createServer((_request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({ jsonrpc: "2.0", id: "0", result: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKGLpA5E8Kd5H" }),
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    try {
      await expect(checkedRpc({ cluster: "localnet", rpcUrl: `http://127.0.0.1:${port}` })).rejects.toThrow(
        /mainnet/i,
      );
    } finally {
      server.close();
    }
  });
});

describe("a send that fails halfway", () => {
  it("stops there, and keeps the signature that may still land", async () => {
    const signature = "5".repeat(88) as Signature;
    const message = { instructions: [] } as unknown as TransactionMessage & TransactionMessageWithFeePayer;
    const send = vi
      .fn()
      .mockResolvedValueOnce("first")
      .mockRejectedValue(
        createFailedToSendTransactionError(
          failedSingleTransactionPlanResult(message, new Error("block height exceeded"), { signature }),
        ),
      );
    const lines: string[] = [];

    await expect(
      execute({
        deployment: { cluster: "devnet", rpcUrl: "https://node.example" } as never,
        rpc: {} as never,
        signer: { address: addressOf(5) } as never,
        steps: ["First", "Second", "Third"].map((label) => ({ label, instructions: [] })),
        send: true,
        independent: false,
        confirm: async () => true,
        log: (line) => lines.push(line),
        chain: { simulate: async () => ({ computeUnits: 1 }), send },
      }),
    ).rejects.toThrow();

    expect(send).toHaveBeenCalledTimes(2);
    expect(lines).toContain(`This transaction may still go through: ${signature}`);
    expect(lines).toContain('Stopped at "Second". 1 transaction(s) before it are on chain.');
  });
});

describe("the minimum a position agreed to", () => {
  it("is the smaller of its own and the pool’s", () => {
    expect(minimumDebt(10n, 8_000n)).toBe(10n);
    expect(minimumDebt(8_000n, 10n)).toBe(10n);
  });

  it("is read from the account of the position", async () => {
    const data = getBorrowPositionEncoder().encode({
      market: addressOf(9),
      owner: addressOf(8),
      collateralPool: addressOf(1),
      debtPool: addressOf(3),
      collateralAmount: 1n,
      scaledDebt: 2n,
      agreedMinBorrow: 12_345n,
      bump: 255,
    });
    const rpc = {
      getProgramAccounts: () => ({
        send: async () => [
          { pubkey: addressOf(7), account: { data: [getBase64Decoder().decode(data), "base64"] } },
        ],
      }),
    };

    const [record] = await fetchBorrowRecords(rpc as never, addressOf(9));

    expect(record).toMatchObject({ owner: addressOf(8), agreedMinBorrow: 12_345n });
  });
});
