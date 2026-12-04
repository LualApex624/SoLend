// A throwaway market on a local validator. Every key lives in this process only, the
// validator is told not to read the user's Solana wallet, and nothing leaves the machine.
import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  address,
  airdropFactory,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  generateKeyPairSigner,
  lamports,
  type Address,
  type Instruction,
} from "@solana/kit";

import {
  borrowInstructions,
  depositCollateralInstructions,
  depositInstructions,
} from "../../src/chain/actions.ts";
import { fetchMarket } from "../../src/chain/market.ts";
import { fetchHoldings } from "../../src/chain/positions.ts";
import { send } from "../../src/chain/send.ts";
import type { Deployment } from "../../src/config/deployment.ts";
import { DEMO_ORACLE_PROGRAM_ADDRESS } from "../../src/generated/demo-oracle/index.ts";
import { SOLEND_PROGRAM_ADDRESS } from "../../src/generated/solend/index.ts";
import { ASSETS, planMarket, priceStep, tokenStep, type AssetSymbol } from "../ops/market.ts";

const repository = fileURLToPath(new URL("../../..", import.meta.url));

export interface LocalnetOptions {
  rpcPort?: number;
  faucetUrl?: string;
  /** Seconds between price refreshes. Pools refuse prices older than five minutes. */
  refreshSecs?: number;
}

export async function startLocalnet(options: LocalnetOptions = {}) {
  const rpcPort = options.rpcPort ?? 8899;
  const rpcUrl = `http://127.0.0.1:${rpcPort}`;
  const rpcSubscriptionsUrl = `ws://127.0.0.1:${rpcPort + 1}`;
  const rpc = createSolanaRpc(rpcUrl);
  const rpcSubscriptions = createSolanaRpcSubscriptions(rpcSubscriptionsUrl);
  if (await answers(rpc)) {
    throw new Error(`Something already answers on ${rpcUrl}. Stop it or choose another port.`);
  }

  const admin = await generateKeyPairSigner();
  const validator = await startValidator(rpc, rpcPort, admin.address);
  const airdrop = airdropFactory({ rpc, rpcSubscriptions } as never);
  const giveSol = (to: Address, sol: bigint) =>
    airdrop({ recipientAddress: to, lamports: lamports(sol * 1_000_000_000n), commitment: "confirmed" });

  const plan = await planMarket({ rpc, admin, marketId: 0 });
  const deployment: Deployment = {
    cluster: "localnet",
    rpcUrl,
    rpcSubscriptionsUrl,
    faucetUrl: options.faucetUrl,
    market: plan.market,
    pools: plan.pools,
  };
  const prices = new Map<string, number>(ASSETS.map((asset) => [asset.symbol, asset.usd]));
  const submit = (signer: typeof admin, instructions: Instruction[]) =>
    send({ deployment, signer, instructions, version: 1 });

  async function seed() {
    await giveSol(admin.address, 500n);
    for (const step of plan.steps) await submit(admin, step.instructions);
    await seedPositions();
  }

  /** Test SOL for fees and a supply of every demo token. */
  async function fund(owner: Address) {
    await giveSol(owner, 5n);
    const step = await tokenStep(admin, await fetchMarket(rpc, deployment), owner);
    await submit(admin, step.instructions);
  }

  async function seedPositions() {
    const lend = async (symbol: AssetSymbol, amount: bigint) => {
      const lender = await newUser();
      const snapshot = await fetchMarket(rpc, deployment);
      const pool = poolOf(snapshot, symbol);
      const holdings = await fetchHoldings(rpc, snapshot, lender.address);
      const holding = holdings.pools.find((entry) => entry.pool === pool.address)!;
      await submit(
        lender,
        await depositInstructions({ owner: lender, pool, holding, amount, minSharesOut: 0n }),
      );
    };
    const borrow = async (collateralSymbol: AssetSymbol, collateralAmount: bigint, owed: bigint) => {
      const borrower = await newUser();
      let snapshot = await fetchMarket(rpc, deployment);
      const read = async () => {
        const holdings = await fetchHoldings(rpc, snapshot, borrower.address);
        const collateral = poolOf(snapshot, collateralSymbol);
        const debt = poolOf(snapshot, "tUSDC");
        const position = holdings.borrows.find(
          (entry) => entry.collateralPool === collateral.address && entry.debtPool === debt.address,
        )!;
        return { owner: borrower, market: snapshot, collateral, debt, position };
      };
      await submit(
        borrower,
        await depositCollateralInstructions({ ...(await read()), amount: collateralAmount }),
      );
      snapshot = await fetchMarket(rpc, deployment);
      await submit(borrower, await borrowInstructions({ ...(await read()), amount: owed }));
    };

    await lend("tUSDC", 20_000_000_000n);
    await lend("tUSDC", 20_000_000_000n);
    await lend("tSOL", 150_000_000_000n);
    await lend("tmSOL", 60_000_000_000n);
    await borrow("tSOL", 100_000_000_000n, 8_000_000_000n);
    await borrow("tmSOL", 40_000_000_000n, 4_000_000_000n);
    await borrow("tSOL", 150_000_000_000n, 15_000_000_000n);
  }

  async function newUser() {
    const user = await generateKeyPairSigner();
    await fund(user.address);
    return user;
  }

  async function publishPrices() {
    const step = await priceStep(admin, await fetchMarket(rpc, deployment), prices);
    await submit(admin, step.instructions);
  }

  async function setPrice(symbol: string, usd: number) {
    if (!prices.has(symbol)) throw new Error(`Unknown asset ${symbol}.`);
    if (!Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) throw new Error("Invalid price.");
    prices.set(symbol, usd);
    await publishPrices();
  }

  try {
    await seed();
  } catch (error) {
    await terminate(validator);
    throw error;
  }
  const timer = setInterval(
    () => publishPrices().catch((error) => console.error("Price refresh failed:", error.message)),
    (options.refreshSecs ?? 30) * 1000,
  );
  async function stop() {
    clearInterval(timer);
    await terminate(validator);
  }

  return { deployment, rpc, admin: admin.address, fund, setPrice, publishPrices, stop };
}

export type Localnet = Awaited<ReturnType<typeof startLocalnet>>;

function poolOf(snapshot: Awaited<ReturnType<typeof fetchMarket>>, symbol: string) {
  return snapshot.pools.find((pool) => pool.config.symbol === symbol)!;
}

async function answers(rpc: ReturnType<typeof createSolanaRpc>): Promise<boolean> {
  try {
    await rpc.getSlot().send({ abortSignal: AbortSignal.timeout(1_000) });
    return true;
  } catch {
    return false;
  }
}

async function startValidator(
  rpc: ReturnType<typeof createSolanaRpc>,
  rpcPort: number,
  mintAddress: string,
): Promise<ChildProcess> {
  const ledger = `${repository}/test-ledger/localnet-${rpcPort}`;
  mkdirSync(`${repository}/test-ledger`, { recursive: true });
  const log = openSync(`${repository}/test-ledger/validator-${rpcPort}.log`, "w");
  const program = (id: string, name: string) => ["--bpf-program", id, `${repository}/target/deploy/${name}.so`];
  const child = spawn(
    "solana-test-validator",
    [
      "--reset",
      "--quiet",
      "--ledger", ledger,
      "--bind-address", "127.0.0.1",
      "--rpc-port", String(rpcPort),
      "--faucet-port", String(rpcPort + 1_001),
      // Naming a mint address keeps the validator away from the user's keypair file.
      "--mint", address(mintAddress),
      ...program(SOLEND_PROGRAM_ADDRESS, "solend"),
      ...program(DEMO_ORACLE_PROGRAM_ADDRESS, "demo_oracle"),
    ],
    { stdio: ["ignore", log, log] },
  );
  closeSync(log);
  let failed: Error | undefined;
  child.on("error", (error) => (failed = error));

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (failed) throw failed;
    if (child.exitCode !== null) throw new Error("The validator stopped, see test-ledger/ logs.");
    if ((await answers(rpc)) && (await rpc.getSlot().send()) > 1n) return child;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await terminate(child);
  throw new Error("The validator did not start within a minute.");
}

function terminate(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", () => resolve());
    child.kill("SIGINT");
  });
}
