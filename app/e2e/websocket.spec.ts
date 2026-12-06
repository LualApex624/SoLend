// A public node sometimes refuses the WebSocket that confirmations wait on, after accepting
// the transaction. The send must then ask the node what became of it, not report a failure.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import { address } from "@solana/kit";

import { runCli } from "../scripts/ops/cli.ts";
import { fetchMarket } from "../src/chain/market.ts";
import { parseDeployment } from "../src/config/deployment.ts";
import { airdrop, localDeployment, rpcOf } from "./chain.ts";

test("creates a whole market when the node refuses every WebSocket connection", async () => {
  const local = localDeployment();
  const folder = mkdtempSync(join(tmpdir(), "solend-socket-"));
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
        local.rpcUrl,
        // Nothing listens on port 1.
        "--ws",
        "ws://127.0.0.1:1",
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
    const deployment = parseDeployment(JSON.parse(readFileSync(join(folder, "market.json"), "utf8")));
    const market = await fetchMarket(rpcOf({ ...deployment, rpcUrl: local.rpcUrl }), deployment);
    expect(market.pools).toHaveLength(3);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
