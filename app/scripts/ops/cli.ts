// The operator's commands. Everything is a dry run until `--send` is given, and the entry
// point in main.ts makes sending ask a person to type the name of the cluster.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { fetchEncodedAccount, isAddress, isSolanaError, type Address } from "@solana/kit";

import { explainError } from "../../src/chain/errors.ts";
import { fetchMarket } from "../../src/chain/market.ts";
import { fetchBorrowRecords } from "../../src/chain/positions.ts";
import { parseDeployment, type Deployment } from "../../src/config/deployment.ts";
import { getSetPauseInstruction, getUpdateRiskConfigInstruction } from "../../src/generated/solend/index.ts";
import { poolConfigOf, positionsOf } from "./exports.ts";
import { checkedRpc, chooseSigner, connect, parseCluster, type Confirm } from "./guard.ts";
import { planMarket, priceStep, tokenStep } from "./market.ts";
import { blockedBy, planPause } from "./pause.ts";
import { parseInterval, republish } from "./prices.ts";
import { planRiskUpdates } from "./risk.ts";
import { execute, type Step } from "./run.ts";

const USAGE = `Usage: pnpm ops <command> [options]

  export         --deployment <file> --out <folder>
  risk-update    --deployment <file> --config <pool config file>
  pause          --deployment <file> --block <all|none|deposit,collateral,borrow> [--pool <name>]
  create-market  --cluster <devnet|localnet> --out <deployment file> [--market-id <n>]
                 [--rpc <url>] [--ws <url>]
  prices         --deployment <file> [--set <pool>=<dollars>] [--every <30 to 240 seconds>]
  give-tokens    --deployment <file> --to <wallet address>

Every command but export builds transactions. Name who signs them:
  --authority <address>   dry run only: shows and simulates, reads no key
  --keypair <file>        a Solana CLI keypair file
  --send                  sign and send, after you type the cluster name`;

const DEVNET = { rpc: "https://api.devnet.solana.com", ws: "wss://api.devnet.solana.com" };
const LOCAL = { rpc: "http://127.0.0.1:8899", ws: "ws://127.0.0.1:8900" };

export interface Io {
  /** Folder the command was typed in: the paths of its options start there. */
  cwd: string;
  log: (line: string) => void;
  error: (line: string) => void;
  confirm: Confirm;
}

function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      deployment: { type: "string" },
      out: { type: "string" },
      config: { type: "string" },
      cluster: { type: "string" },
      "market-id": { type: "string", default: "0" },
      rpc: { type: "string" },
      ws: { type: "string" },
      set: { type: "string", multiple: true, default: [] },
      every: { type: "string" },
      to: { type: "string" },
      block: { type: "string" },
      pool: { type: "string" },
      authority: { type: "string" },
      keypair: { type: "string" },
      send: { type: "boolean", default: false },
    },
  });
}

type Values = ReturnType<typeof parse>["values"];

/** Runs one command and returns its exit code. */
export async function runCli(argv: string[], io: Io): Promise<number> {
  try {
    const { values, positionals } = parse(argv);
    const command = commandsFor(values, io)[positionals[0] ?? ""];
    if (!command) {
      io.error(USAGE);
      return 1;
    }
    await command();
    return 0;
  } catch (error) {
    // Messages written here pass as they are, library errors become a sentence.
    io.error(isSolanaError(error) || !(error instanceof Error) ? explainError(error) : error.message);
    return 1;
  }
}

function commandsFor(values: Values, io: Io): Record<string, () => Promise<void>> {
  const path = (file: string) => resolve(io.cwd, file);

  function need(name: keyof typeof values): string {
    const value = values[name];
    if (typeof value !== "string") throw new Error(`--${name} is required.\n\n${USAGE}`);
    return value;
  }

  function walletAddress(name: "to"): Address {
    const value = need(name);
    if (!isAddress(value)) throw new Error(`--${name} must be an address.`);
    return value;
  }

  const signer = () =>
    chooseSigner({
      keypair: values.keypair && path(values.keypair),
      authority: values.authority,
      send: values.send,
    });

  async function open() {
    const { deployment, rpc } = await connect(path(need("deployment")));
    return { deployment, rpc, market: await fetchMarket(rpc, deployment) };
  }

  async function run(
    context: { deployment: Deployment; rpc: Awaited<ReturnType<typeof checkedRpc>> },
    by: Awaited<ReturnType<typeof signer>>,
    steps: Step[],
    independent: boolean,
  ) {
    return execute({
      ...context,
      signer: by,
      steps,
      independent,
      send: values.send,
      confirm: io.confirm,
      log: io.log,
    });
  }

  return {
    async export() {
      const { rpc, market } = await open();
      const folder = path(need("out"));
      mkdirSync(folder, { recursive: true });
      const records = await fetchBorrowRecords(rpc, market.address);
      const files = {
        "pool-config.json": poolConfigOf(market),
        "positions.json": positionsOf(market, records),
      };
      for (const [name, content] of Object.entries(files)) {
        writeFileSync(resolve(folder, name), `${JSON.stringify(content, null, 2)}\n`);
        io.log(`Wrote ${resolve(folder, name)}`);
      }
      io.log(`Admin: ${market.data.admin}`);
      io.log(`Risk authority: ${market.data.riskAuthority}`);
      io.log("Read only: nothing was signed or sent.");
    },

    async "risk-update"() {
      const { deployment, rpc, market } = await open();
      const updates = planRiskUpdates(market, JSON.parse(readFileSync(path(need("config")), "utf8")));
      if (updates.length === 0) {
        io.log("The chain already holds these parameters. Nothing to send.");
        return;
      }
      const by = await signer();
      const steps = updates.map((update): Step => {
        io.log(`\n${update.symbol}`);
        for (const [field, before, after] of update.changes) io.log(`  ${field}: ${before} to ${after}`);
        return {
          label: `Update the risk parameters of ${update.symbol}`,
          instructions: [
            getUpdateRiskConfigInstruction({
              authority: by,
              market: market.address,
              pool: update.pool.address,
              risk: update.risk,
            }),
          ],
        };
      });
      io.log("");
      await run({ deployment, rpc }, by, steps, true);
    },

    async pause() {
      const { deployment, rpc, market } = await open();
      const changes = planPause(market, { block: need("block"), pool: values.pool });
      if (changes.length === 0) {
        io.log("The chain already holds these flags. Nothing to send.");
        return;
      }
      const by = await signer();
      const steps = changes.map((change): Step => ({
        label: `${change.symbol}: block ${blockedBy(change.after)} (now ${blockedBy(change.before)})`,
        instructions: [
          getSetPauseInstruction({
            authority: by,
            market: market.address,
            pool: change.pool.address,
            flags: change.after,
          }),
        ],
      }));
      await run({ deployment, rpc }, by, steps, true);
    },

    async "create-market"() {
      const cluster = parseCluster(need("cluster"));
      const defaults = cluster === "devnet" ? DEVNET : LOCAL;
      const out = path(need("out"));
      const marketId = Number(values["market-id"]);
      if (!Number.isInteger(marketId) || marketId < 0 || marketId > 0xffff) {
        throw new Error("--market-id must be a whole number up to 65535.");
      }
      const endpoints = { cluster, rpcUrl: values.rpc ?? defaults.rpc, rpcSubscriptionsUrl: values.ws ?? defaults.ws };
      const rpc = await checkedRpc(endpoints);
      const by = await signer();
      const plan = await planMarket({ rpc, admin: by, marketId });
      const deployment = parseDeployment({ ...endpoints, market: plan.market, pools: plan.pools });
      if ((await fetchEncodedAccount(rpc, plan.market)).exists) {
        throw new Error(`This wallet already has a market ${marketId}. Choose another --market-id.`);
      }
      io.log(`New market ${plan.market}, administered by the signer.`);
      const sent = await run({ deployment, rpc }, by, plan.steps, false);
      if (sent.length === plan.steps.length) {
        writeFileSync(out, `${JSON.stringify(deployment, null, 2)}\n`);
        io.log(`Wrote ${out}`);
      }
    },

    async prices() {
      const { deployment, rpc, market } = await open();
      const changes = new Map(
        values.set.map((entry): [string, number] => {
          const [symbol, usd] = entry.split("=");
          if (!symbol || !usd) throw new Error("--set takes <pool>=<dollars>.");
          return [symbol, Number(usd)];
        }),
      );
      const seconds = values.every === undefined ? null : parseInterval(values.every);
      const by = await signer();
      if (seconds !== null) {
        io.log(`Confirming also lets this key republish these prices every ${seconds} seconds until Ctrl+C.`);
      }
      const sent = await run({ deployment, rpc }, by, [await priceStep(by, market, changes)], true);
      if (seconds === null || sent.length === 0) return;
      await republish({
        wait: () => new Promise((done) => setTimeout(done, seconds * 1000)),
        // The confirmation above covers this loop, which only republishes what is on chain.
        refresh: async () => {
          const step = await priceStep(by, await fetchMarket(rpc, deployment), new Map());
          await execute({
            deployment,
            rpc,
            signer: by,
            steps: [step],
            independent: true,
            send: true,
            confirm: async () => true,
            log: io.log,
          });
        },
        report: io.error,
      });
    },

    async "give-tokens"() {
      const { deployment, rpc, market } = await open();
      const owner = walletAddress("to");
      const by = await signer();
      await run({ deployment, rpc }, by, [await tokenStep(by, market, owner)], true);
    },
  };
}
