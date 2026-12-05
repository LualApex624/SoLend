// A public node answers HTTP 429 to requests beyond its rate limit. Creating a market takes
// many requests in a row, so a refused one has to be asked again.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import { address } from "@solana/kit";

import { runCli } from "../scripts/ops/cli.ts";
import { fetchMarket } from "../src/chain/market.ts";
import { parseDeployment } from "../src/config/deployment.ts";
import { airdrop, localDeployment, rpcOf } from "./chain.ts";

/** Stands in front of the local validator and refuses one request out of `every`. */
async function limitedNode(target: string, every: number) {
  let seen = 0;
  let refused = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    seen += 1;
    if (seen % every === 0) {
      refused += 1;
      response.writeHead(429).end("Too Many Requests");
      return;
    }
    const answer = await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: Buffer.concat(chunks),
    });
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    refused: () => refused,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

test("creates a whole market through a node that keeps refusing requests", async () => {
  const local = localDeployment();
  const node = await limitedNode(local.rpcUrl, 5);
  const folder = mkdtempSync(join(tmpdir(), "solend-limit-"));
  try {
    // A throwaway wallet in a temporary folder. Silent, so no recovery phrase is printed.
    const key = join(folder, "key.json");
    execFileSync("solana-keygen", ["new", "--no-bip39-passphrase", "--silent", "--outfile", key]);
    await airdrop(local, address(execFileSync("solana-keygen", ["pubkey", key], { encoding: "utf8" }).trim()));

    const lines: string[] = [];
    const code = await runCli(
      [
        "create-market",
        "--cluster",
        "localnet",
        "--rpc",
        node.url,
        "--ws",
        local.rpcSubscriptionsUrl,
        "--out",
        "market.json",
        "--keypair",
        "key.json",
        "--send",
      ],
      {
        cwd: folder,
        log: (line) => lines.push(line),
        error: (line) => lines.push(line),
        confirm: async () => true,
      },
    );

    expect(code, lines.join("\n")).toBe(0);
    expect(node.refused()).toBeGreaterThan(5);
    const deployment = parseDeployment(JSON.parse(readFileSync(join(folder, "market.json"), "utf8")));
    const market = await fetchMarket(rpcOf({ ...deployment, rpcUrl: local.rpcUrl }), deployment);
    expect(market.pools).toHaveLength(3);
  } finally {
    node.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
