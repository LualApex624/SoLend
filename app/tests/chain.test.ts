// Parsing of everything the app receives from outside: its configuration and raw accounts.
import { createHash } from "node:crypto";

import { getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";

import { programData } from "../src/chain/market.ts";
import { decodeClockTime, decodePriceUpdate } from "../src/chain/oracleAccount.ts";
import { assertAllowedGenesis, parseDeployment } from "../src/config/deployment.ts";
import { SOLEND_PROGRAM_ADDRESS } from "../src/generated/solend/index.ts";

const addressOf = (byte: number) => getAddressDecoder().decode(new Uint8Array(32).fill(byte));

const deployment = {
  cluster: "localnet",
  rpcUrl: "http://127.0.0.1:8899",
  rpcSubscriptionsUrl: "ws://127.0.0.1:8900",
  market: addressOf(1),
  pools: [{ symbol: "tSOL", name: "Test SOL", pool: addressOf(2), priceAccount: addressOf(3) }],
};

describe("deployment file", () => {
  it("accepts a localnet description", () => {
    expect(parseDeployment(deployment).pools[0]?.symbol).toBe("tSOL");
  });

  it.each([
    ["mainnet", { cluster: "mainnet-beta" }],
    ["a remote server called localnet", { rpcUrl: "https://api.mainnet-beta.solana.com" }],
    ["a bad market address", { market: "not-an-address" }],
    ["an empty pool list", { pools: [] }],
    ["a non web URL", { rpcUrl: "file:///etc/passwd" }],
  ])("refuses %s", (_label, change) => {
    expect(() => parseDeployment({ ...deployment, ...change })).toThrow(/deployment/i);
  });

  it("allows a test faucet on this machine only", () => {
    const local = { ...deployment, faucetUrl: "http://127.0.0.1:8898" };
    expect(parseDeployment(local).faucetUrl).toBe("http://127.0.0.1:8898");
    expect(() => parseDeployment({ ...local, faucetUrl: "https://example.com" })).toThrow(
      /deployment/i,
    );
    const devnet = { ...local, cluster: "devnet", rpcUrl: "https://api.devnet.solana.com" };
    expect(() => parseDeployment(devnet)).toThrow(/faucet/i);
  });

  const mainnet = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKGLpA5E8Kd5H";
  const devnet = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
  const testnet = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";

  it.each(["localnet", "devnet"] as const)(
    "never lets a %s deployment talk to mainnet, whatever the file says",
    (cluster) => {
      expect(() => assertAllowedGenesis(mainnet, cluster)).toThrow(/mainnet/i);
    },
  );

  it("accepts only devnet behind a devnet deployment", () => {
    expect(() => assertAllowedGenesis(devnet, "devnet")).not.toThrow();
    expect(() => assertAllowedGenesis(testnet, "devnet")).toThrow(/not devnet/i);
    expect(() => assertAllowedGenesis(addressOf(9), "devnet")).toThrow(/not devnet/i);
  });

  it("accepts only a private chain behind a localnet deployment", () => {
    expect(() => assertAllowedGenesis(addressOf(9), "localnet")).not.toThrow();
    expect(() => assertAllowedGenesis(devnet, "localnet")).toThrow(/public network/i);
    expect(() => assertAllowedGenesis(testnet, "localnet")).toThrow(/public network/i);
  });
});

/** Bytes laid out as `PriceUpdateV2` in the Pyth receiver SDK. */
function priceUpdateBytes(verification: number[]) {
  const name = createHash("sha256").update("account:PriceUpdateV2").digest().subarray(0, 8);
  const message = Buffer.alloc(32 + 8 + 8 + 4 + 8 * 4);
  message.fill(7, 0, 32);
  message.writeBigInt64LE(15_000_000_000n, 32);
  message.writeBigUInt64LE(15_000_000n, 40);
  message.writeInt32LE(-8, 48);
  message.writeBigInt64LE(1_000_123n, 52);
  return new Uint8Array(
    Buffer.concat([name, Buffer.alloc(32, 4), Buffer.from(verification), message, Buffer.alloc(9)]),
  );
}

describe("price account", () => {
  it("reads a fully verified update", () => {
    expect(decodePriceUpdate(priceUpdateBytes([1]))).toEqual({
      writeAuthority: addressOf(4),
      feedId: new Uint8Array(32).fill(7),
      price: 15_000_000_000n,
      confidence: 15_000_000n,
      exponent: -8,
      publishTime: 1_000_123n,
      fullyVerified: true,
    });
  });

  it("reads a partial update, one byte longer, as unverified", () => {
    const quote = decodePriceUpdate(priceUpdateBytes([0, 5]));

    expect(quote.fullyVerified).toBe(false);
    expect(quote.publishTime).toBe(1_000_123n);
  });

  it("refuses another account type", () => {
    expect(() => decodePriceUpdate(new Uint8Array(134))).toThrow(/price account/i);
  });
});

describe("clock", () => {
  it("reads the chain time", () => {
    const data = Buffer.alloc(40);
    data.writeBigInt64LE(1_700_000_000n, 32);

    expect(decodeClockTime(new Uint8Array(data))).toBe(1_700_000_000n);
  });
});

describe("an account read from the network", () => {
  const discriminator = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const account = {
    exists: true,
    address: addressOf(1),
    programAddress: SOLEND_PROGRAM_ADDRESS,
    data: new Uint8Array([...discriminator, 9]),
  } as never as Parameters<typeof programData>[0] & object;

  it("is read when the lending program owns it and its type matches", () => {
    expect(programData(account, discriminator, "market")).toHaveLength(9);
  });

  it.each([
    ["another program owns it", { programAddress: addressOf(9) }],
    ["its type differs", { data: new Uint8Array(9) }],
    ["it does not exist", { exists: false }],
  ])("is refused when %s", (_label, change) => {
    const forged = { ...account, ...change } as typeof account;

    expect(() => programData(forged, discriminator, "market")).toThrow(/market account/);
  });
});
