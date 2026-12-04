// The operator's command line against the local validator: what it reads, signs and writes.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";
import { address, generateKeyPairSigner } from "@solana/kit";

import { runCli } from "../scripts/ops/cli.ts";
import { fetchMarket } from "../src/chain/market.ts";
import { fetchHoldings } from "../src/chain/positions.ts";
import { parseDeployment } from "../src/config/deployment.ts";
import { airdrop, localDeployment, rpcOf } from "./chain.ts";

test("reads its options, signs only when confirmed and writes the files it names", async () => {
  const local = localDeployment();
  const folder = mkdtempSync(join(tmpdir(), "solend-ops-"));
  try {
    // A throwaway wallet in a temporary folder. Silent, so no recovery phrase is printed.
    const key = join(folder, "key.json");
    execFileSync("solana-keygen", ["new", "--no-bip39-passphrase", "--silent", "--outfile", key]);
    const wallet = address(execFileSync("solana-keygen", ["pubkey", key], { encoding: "utf8" }).trim());
    await airdrop(local, wallet);

    const ops = async (answer: boolean | null, ...argv: string[]) => {
      const lines: string[] = [];
      const code = await runCli(argv, {
        cwd: folder,
        log: (line) => lines.push(line),
        error: (line) => lines.push(line),
        confirm: async () => {
          expect(answer, "this command must not ask to send").not.toBeNull();
          return answer!;
        },
      });
      return { code, text: lines.join("\n") };
    };
    const create = [
      "create-market",
      "--cluster",
      "localnet",
      "--rpc",
      local.rpcUrl,
      "--ws",
      local.rpcSubscriptionsUrl,
      "--out",
      "market.json",
      "--keypair",
      "key.json",
    ];
    const file = join(folder, "market.json");

    const rehearsal = await ops(null, ...create);
    expect(rehearsal.text).toContain("Dry run: nothing was signed or sent.");
    expect(rehearsal.code).toBe(0);
    const declined = await ops(false, ...create, "--send");
    expect(declined.text).toContain("Not confirmed. Nothing was signed or sent.");
    expect(existsSync(file)).toBe(false);

    expect((await ops(true, ...create, "--send")).code).toBe(0);
    const deployment = parseDeployment(JSON.parse(readFileSync(file, "utf8")));
    const rpc = rpcOf(deployment);
    const read = () => fetchMarket(rpc, deployment);

    const again = await ops(null, ...create);
    expect(again.text).toContain("This wallet already has a market 0.");
    expect(again.code).toBe(1);

    const onMarket = (command: string, ...argv: string[]) => [command, "--deployment", "market.json", ...argv];
    const exported = await ops(null, ...onMarket("export", "--out", "exports"));
    expect(exported.text).toContain("Read only: nothing was signed or sent.");
    const configFile = join(folder, "exports", "pool-config.json");
    const config = JSON.parse(readFileSync(configFile, "utf8"));
    expect(config.pools.map((pool: { symbol: string }) => pool.symbol)).toEqual(["SOL", "mSOL", "USDC"]);
    expect(JSON.parse(readFileSync(join(folder, "exports", "positions.json"), "utf8")).positions).toEqual([]);

    const update = onMarket("risk-update", "--config", "exports/pool-config.json");
    expect((await ops(null, ...update)).text).toContain("The chain already holds these parameters.");
    config.pools[0].ltvBps = 6700;
    writeFileSync(configFile, JSON.stringify(config));
    const proposed = await ops(null, ...update, "--authority", wallet);
    expect(proposed.text).toContain("ltvBps: 7000 to 6700");
    expect(proposed.text).toContain("Dry run: nothing was signed or sent.");
    expect((await read()).pools[0]!.data.risk.ltvBps).toBe(7000);

    const pause = onMarket("pause", "--block", "borrow", "--pool", "tSOL");
    expect((await ops(null, ...pause, "--authority", wallet)).text).toContain("tSOL: block borrow");
    expect((await read()).pools[0]!.data.paused).toBe(0);
    expect((await ops(true, ...pause, "--keypair", "key.json", "--send")).code).toBe(0);
    expect((await read()).pools[0]!.data.paused).toBe(4);

    const price = onMarket("prices", "--keypair", "key.json", "--send");
    expect((await ops(null, ...price, "--set", "tSOL")).text).toBe("--set takes <pool>=<dollars>.");
    expect((await ops(true, ...price, "--set", "tSOL=140")).code).toBe(0);
    expect((await read()).pools[0]!.quote!.price).toBe(14_000_000_000n);

    const guest = await generateKeyPairSigner();
    const give = onMarket("give-tokens", "--keypair", "key.json", "--send");
    expect((await ops(null, ...give, "--to", "someone")).text).toBe("--to must be an address.");
    expect((await ops(true, ...give, "--to", guest.address)).code).toBe(0);
    const holdings = await fetchHoldings(rpc, await read(), guest.address);
    expect(holdings.pools[0]!.walletBalance).toBe(200n * 1_000_000_000n);

    // The script itself, fed through a pipe: it cannot answer for a person.
    const script = fileURLToPath(new URL("../scripts/ops/main.ts", import.meta.url));
    const piped = spawnSync(
      process.execPath,
      [script, ...onMarket("pause", "--block", "all", "--keypair", "key.json", "--send")],
      { cwd: folder, input: "localnet\n", encoding: "utf8", env: { ...process.env, INIT_CWD: folder } },
    );
    expect(piped.status).toBe(1);
    expect(piped.stderr).toContain("Sending needs a person at a terminal.");
    expect((await read()).pools[0]!.data.paused).toBe(4);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
