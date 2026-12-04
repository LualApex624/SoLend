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
  type TransactionSigner,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

import {
  borrowInstructions,
  depositCollateralInstructions,
  depositInstructions,
} from "../../src/chain/actions.ts";
import { fetchMarket } from "../../src/chain/market.ts";
import { fetchHoldings } from "../../src/chain/positions.ts";
import { send } from "../../src/chain/send.ts";
import type { Deployment } from "../../src/config/deployment.ts";
import {
  DEMO_ORACLE_PROGRAM_ADDRESS,
  findPricePda,
  getCreatePriceInstructionAsync,
  getSetPriceInstructionAsync,
} from "../../src/generated/demo-oracle/index.ts";
import {
  findMarketPda,
  findPoolPda,
  getInitializeMarketInstructionAsync,
  getInitializePoolInstructionAsync,
  SOLEND_PROGRAM_ADDRESS,
} from "../../src/generated/solend/index.ts";

const repository = fileURLToPath(new URL("../../..", import.meta.url));
const MARKET_ID = 0;
const PRICE_EXPONENT = -8;

const rateModel = {
  baseRateBps: 200,
  slope1Bps: 1_000,
  slope2Bps: 10_000,
  kinkBps: 8_000,
  reserveFactorBps: 1_000,
};

const ASSETS = [
  { symbol: "tSOL", riskSymbol: "SOL", name: "Test SOL", decimals: 9, usd: 150, ltv: 7_000, threshold: 8_000, bonus: 500, faucet: 200n },
  { symbol: "tmSOL", riskSymbol: "mSOL", name: "Test staked SOL", decimals: 9, usd: 165, ltv: 6_500, threshold: 7_500, bonus: 700, faucet: 100n },
  { symbol: "tUSDC", riskSymbol: "USDC", name: "Test dollar", decimals: 6, usd: 1, ltv: 0, threshold: 0, bonus: 0, faucet: 20_000n },
] as const;

type Symbol = (typeof ASSETS)[number]["symbol"];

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

  const [market] = await findMarketPda({ creator: admin.address, marketId: MARKET_ID });
  const mints = {} as Record<Symbol, TransactionSigner>;
  const deployment: Deployment = {
    cluster: "localnet",
    rpcUrl,
    rpcSubscriptionsUrl,
    faucetUrl: options.faucetUrl,
    market,
    pools: [],
  };
  const feeds = new Map<Symbol, { feedId: Uint8Array; usd: number }>();
  const submit = (signer: TransactionSigner, instructions: Instruction[]) =>
    send({ deployment, signer, instructions, version: 1 });

  async function seed() {
    await giveSol(admin.address, 500n);
    await submit(admin, [
      await getInitializeMarketInstructionAsync({
        creator: admin,
        marketId: MARKET_ID,
        riskAuthority: admin.address,
        oracleProgram: DEMO_ORACLE_PROGRAM_ADDRESS,
      }),
    ]);
    for (const [index, asset] of ASSETS.entries()) {
      const mint = await createMint(asset.decimals);
      mints[asset.symbol] = mint;
      const feedId = new Uint8Array(32).fill(index + 1);
      feeds.set(asset.symbol, { feedId, usd: asset.usd });
      const [priceAccount] = await findPricePda({ authority: admin.address, feedId });
      await submit(admin, [
        await getCreatePriceInstructionAsync({ authority: admin, feedId, ...quote(asset.usd) }),
      ]);
      const unit = 10n ** BigInt(asset.decimals);
      await submit(admin, [
        await getInitializePoolInstructionAsync({
          admin,
          market,
          mint: mint.address,
          priceFeedId: feedId,
          priceAccount,
          risk: {
            ltvBps: asset.ltv,
            liquidationThresholdBps: asset.threshold,
            liquidationBonusBps: asset.bonus,
            supplyCap: 1_000_000n * unit,
            collateralCap: asset.threshold > 0 ? 100_000n * unit : 0n,
            borrowCap: 800_000n * unit,
            minBorrow: asset.symbol === "tUSDC" ? 10n * unit : unit / 10n,
            maxPriceAgeSecs: 300,
            maxConfidenceBps: 200,
          },
          rateModel,
        }),
      ]);
      const [pool] = await findPoolPda({ market, mint: mint.address });
      deployment.pools.push({
        symbol: asset.symbol,
        riskSymbol: asset.riskSymbol,
        name: asset.name,
        pool,
        priceAccount,
      });
    }
    await seedPositions();
  }

  async function createMint(decimals: number): Promise<TransactionSigner> {
    const mint = await generateKeyPairSigner();
    const space = BigInt(getMintSize());
    const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
    await submit(admin, [
      getCreateAccountInstruction({
        payer: admin,
        newAccount: mint,
        lamports: rent,
        space,
        programAddress: TOKEN_PROGRAM_ADDRESS,
      }),
      getInitializeMint2Instruction({
        mint: mint.address,
        decimals,
        mintAuthority: admin.address,
      }),
    ]);
    return mint;
  }

  /** Test SOL for fees and a supply of every demo token. */
  async function fund(owner: Address) {
    await giveSol(owner, 5n);
    const instructions: Instruction[] = [];
    for (const asset of ASSETS) {
      const mint = mints[asset.symbol].address;
      const [token] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
      instructions.push(
        await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner, mint }),
        getMintToInstruction({
          mint,
          token,
          mintAuthority: admin,
          amount: asset.faucet * 10n ** BigInt(asset.decimals),
        }),
      );
    }
    await submit(admin, instructions);
  }

  async function seedPositions() {
    const lend = async (symbol: Symbol, amount: bigint) => {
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
    const borrow = async (collateralSymbol: Symbol, collateralAmount: bigint, owed: bigint) => {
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
    const instructions = await Promise.all(
      ASSETS.map((asset) => {
        const feed = feeds.get(asset.symbol)!;
        return getSetPriceInstructionAsync({
          authority: admin,
          feedId: feed.feedId,
          ...quote(feed.usd),
        });
      }),
    );
    await submit(admin, instructions);
  }

  async function setPrice(symbol: string, usd: number) {
    const feed = feeds.get(symbol as Symbol);
    if (!feed) throw new Error(`Unknown asset ${symbol}.`);
    if (!Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) throw new Error("Invalid price.");
    feed.usd = usd;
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

/** Price and confidence as the oracle stores them, with 0.1% of uncertainty. */
function quote(usd: number) {
  const price = BigInt(Math.round(usd * 1e8));
  // The two builders name the price argument differently from the price account.
  return { priceArg: price, confidence: price / 1000n, exponent: PRICE_EXPONENT };
}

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
