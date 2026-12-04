// `pnpm ops`: the operator's commands. Everything is a dry run until `--send` is given,
// and sending asks a person to type the name of the cluster.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { createNoopSigner, fetchEncodedAccount, isAddress, isSolanaError, type Address } from "@solana/kit";

import { explainError } from "../../src/chain/errors.ts";
import { fetchMarket } from "../../src/chain/market.ts";
import { fetchBorrowRecords } from "../../src/chain/positions.ts";
import { parseDeployment, type Cluster, type Deployment } from "../../src/config/deployment.ts";
import { getSetPauseInstruction, getUpdateRiskConfigInstruction } from "../../src/generated/solend/index.ts";
import { poolConfigOf, positionsOf } from "./exports.ts";
import { askAtTerminal, checkedRpc, connect, loadSigner } from "./guard.ts";
import { planMarket, priceStep, tokenStep } from "./market.ts";
import { blockedBy, planPause } from "./pause.ts";
import { planRiskUpdates } from "./risk.ts";
import { execute, type Step } from "./run.ts";

const USAGE = `Usage: pnpm ops <command> [options]

  export         --deployment <file> --out <folder>
  risk-update    --deployment <file> --config <pool config file>
  pause          --deployment <file> --block <all|none|deposit,collateral,borrow> [--pool <name>]
  create-market  --cluster <devnet|localnet> --out <deployment file> [--market-id <n>]
                 [--rpc <url>] [--ws <url>]
  prices         --deployment <file> [--set <pool>=<dollars>] [--every <seconds>]
  give-tokens    --deployment <file> --to <wallet address>

Every command but export builds transactions. Name who signs them:
  --authority <address>   dry run only: shows and simulates, reads no key
  --keypair <file>        a Solana CLI keypair file
  --send                  sign and send, after you type the cluster name`;

const DEVNET = { rpc: "https://api.devnet.solana.com", ws: "wss://api.devnet.solana.com" };
const LOCAL = { rpc: "http://127.0.0.1:8899", ws: "ws://127.0.0.1:8900" };
// Pools refuse prices older than five minutes at most, a loop faster than this only costs fees.
const MIN_PRICE_INTERVAL = 30;

const { values, positionals } = parseArgs({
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

// `pnpm --dir app` moves into app/, while paths are typed from where the command runs.
const path = (file: string) => resolve(process.env.INIT_CWD ?? process.cwd(), file);

function need(name: keyof typeof values): string {
  const value = values[name];
  if (typeof value !== "string") throw new Error(`--${name} is required.\n\n${USAGE}`);
  return value;
}

function walletAddress(name: "authority" | "to"): Address {
  const value = need(name);
  if (!isAddress(value)) throw new Error(`--${name} must be an address.`);
  return value;
}

async function signer() {
  if (values.keypair) return loadSigner(path(values.keypair));
  if (values.send) throw new Error("--send needs --keypair.");
  return createNoopSigner(walletAddress("authority"));
}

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
    confirm: askAtTerminal,
    log: console.log,
  });
}

const commands: Record<string, () => Promise<void>> = {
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
      console.log(`Wrote ${resolve(folder, name)}`);
    }
    console.log(`Admin: ${market.data.admin}`);
    console.log(`Risk authority: ${market.data.riskAuthority}`);
    console.log("Read only: nothing was signed or sent.");
  },

  async "risk-update"() {
    const { deployment, rpc, market } = await open();
    const updates = planRiskUpdates(market, JSON.parse(readFileSync(path(need("config")), "utf8")));
    if (updates.length === 0) {
      console.log("The chain already holds these parameters. Nothing to send.");
      return;
    }
    const by = await signer();
    const steps = updates.map((update): Step => {
      console.log(`\n${update.symbol}`);
      for (const [field, before, after] of update.changes) console.log(`  ${field}: ${before} to ${after}`);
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
    console.log("");
    await run({ deployment, rpc }, by, steps, true);
  },

  async pause() {
    const { deployment, rpc, market } = await open();
    const changes = planPause(market, { block: need("block"), pool: values.pool });
    if (changes.length === 0) {
      console.log("The chain already holds these flags. Nothing to send.");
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
    const cluster = need("cluster") as Cluster;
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
    console.log(`New market ${plan.market}, administered by the signer.`);
    const sent = await run({ deployment, rpc }, by, plan.steps, false);
    if (sent.length === plan.steps.length) {
      writeFileSync(out, `${JSON.stringify(deployment, null, 2)}\n`);
      console.log(`Wrote ${out}`);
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
    const seconds = values.every === undefined ? null : Number(values.every);
    if (seconds !== null && !(seconds >= MIN_PRICE_INTERVAL)) {
      throw new Error(`--every takes at least ${MIN_PRICE_INTERVAL} seconds.`);
    }
    const by = await signer();
    if (seconds !== null) {
      console.log(`Confirming also lets this key republish these prices every ${seconds} seconds until Ctrl+C.`);
    }
    const sent = await run({ deployment, rpc }, by, [await priceStep(by, market, changes)], true);
    if (seconds === null || sent.length === 0) return;
    for (;;) {
      await new Promise((done) => setTimeout(done, seconds * 1000));
      // The confirmation above covers this loop, which only republishes what is on chain.
      const step = await priceStep(by, await fetchMarket(rpc, deployment), new Map());
      await execute({
        deployment,
        rpc,
        signer: by,
        steps: [step],
        independent: true,
        send: true,
        confirm: async () => true,
        log: console.log,
      }).catch((error: unknown) => console.error(`Price refresh failed: ${explainError(error)}`));
    }
  },

  async "give-tokens"() {
    const { deployment, rpc, market } = await open();
    const owner = walletAddress("to");
    const by = await signer();
    await run({ deployment, rpc }, by, [await tokenStep(by, market, owner)], true);
  },
};

const command = commands[positionals[0] ?? ""];
if (!command) {
  console.error(USAGE);
  process.exit(1);
}
try {
  await command();
} catch (error) {
  // Messages written here pass as they are, library errors become a sentence.
  console.error(isSolanaError(error) || !(error instanceof Error) ? explainError(error) : error.message);
  process.exit(1);
}
