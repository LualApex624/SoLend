// The command line itself, as far as it goes without a network.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { runCli } from "../scripts/ops/cli.ts";

async function ops(...argv: string[]) {
  const out: string[] = [];
  const errors: string[] = [];
  const code = await runCli(argv, {
    cwd: "/nowhere",
    log: (line) => out.push(line),
    error: (line) => errors.push(line),
    confirm: async () => {
      throw new Error("nothing here may ask to send");
    },
  });
  return { code, out: out.join("\n"), errors: errors.join("\n") };
}

describe("the operator command line", () => {
  it.each([[[]], [["deploy"]]])("shows how to use it for %o", async (argv) => {
    const result = await ops(...argv);

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/^Usage: pnpm ops <command>/);
  });

  it("refuses an option it does not know, without a stack trace", async () => {
    const result = await ops("pause", "--force");

    expect(result.code).toBe(1);
    expect(result.errors).toMatch(/--force/);
    expect(result.errors).not.toMatch(/\n {4}at /);
  });

  it("names the option that is missing", async () => {
    expect((await ops("export")).errors).toMatch(/^--deployment is required\./);
    expect((await ops("create-market")).errors).toMatch(/^--cluster is required\./);
  });

  it("reads paths from the folder the command was typed in", async () => {
    const result = await ops("export", "--deployment", "market.json", "--out", "x");

    expect(result.code).toBe(1);
    expect(result.errors).toContain("/nowhere/market.json");
  });

  it("refuses an unknown network and an impossible market number before contacting a node", async () => {
    const unknown = await ops("create-market", "--cluster", "mainnet-beta", "--out", "m.json");
    expect(unknown.errors).toBe("--cluster takes devnet or localnet.");

    for (const id of ["-1", "65536", "1.5", "two"]) {
      const result = await ops(
        "create-market",
        "--cluster",
        "devnet",
        "--out",
        "m.json",
        `--market-id=${id}`,
      );
      expect(result.errors).toBe("--market-id must be a whole number up to 65535.");
    }
  });

  it("runs as a script", () => {
    const script = fileURLToPath(new URL("../scripts/ops/main.ts", import.meta.url));

    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^Usage: pnpm ops <command>/);
  });
});
