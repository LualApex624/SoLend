// The demo market: test mints, demo prices and one pool per asset. The local network
// script and the Devnet setup build it from the same steps.
import {
  generateKeyPairSigner,
  type Address,
  type GetMinimumBalanceForRentExemptionApi,
  type Rpc,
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

import type { MarketSnapshot } from "../../src/chain/market.ts";
import type { DeployedPool } from "../../src/config/deployment.ts";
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
} from "../../src/generated/solend/index.ts";
import type { Step } from "./run.ts";

const PRICE_EXPONENT = -8;

const rateModel = {
  baseRateBps: 200,
  slope1Bps: 1_000,
  slope2Bps: 10_000,
  kinkBps: 8_000,
  reserveFactorBps: 1_000,
};

export const ASSETS = [
  { symbol: "tSOL", riskSymbol: "SOL", name: "Test SOL", decimals: 9, usd: 150, ltv: 7_000, threshold: 8_000, bonus: 500, faucet: 200n },
  { symbol: "tmSOL", riskSymbol: "mSOL", name: "Test staked SOL", decimals: 9, usd: 165, ltv: 6_500, threshold: 7_500, bonus: 700, faucet: 100n },
  { symbol: "tUSDC", riskSymbol: "USDC", name: "Test dollar", decimals: 6, usd: 1, ltv: 0, threshold: 0, bonus: 0, faucet: 20_000n },
] as const;

export type AssetSymbol = (typeof ASSETS)[number]["symbol"];

/** Price and confidence as the oracle stores them, with 0.1% of uncertainty. */
export function quote(usd: number) {
  if (!Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) throw new Error("Invalid price.");
  const price = BigInt(Math.round(usd * 1e8));
  // The two builders name the price argument differently from the price account.
  return { priceArg: price, confidence: price / 1000n, exponent: PRICE_EXPONENT };
}

/** Every transaction of a new market, in order. The admin also holds the risk role. */
export async function planMarket(input: {
  rpc: Rpc<GetMinimumBalanceForRentExemptionApi>;
  admin: TransactionSigner;
  marketId: number;
}) {
  const { rpc, admin, marketId } = input;
  const [market] = await findMarketPda({ creator: admin.address, marketId });
  const space = BigInt(getMintSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  const steps: Step[] = [
    {
      label: `Create market ${marketId}`,
      instructions: [
        await getInitializeMarketInstructionAsync({
          creator: admin,
          marketId,
          riskAuthority: admin.address,
          oracleProgram: DEMO_ORACLE_PROGRAM_ADDRESS,
        }),
      ],
    },
  ];
  const pools: DeployedPool[] = [];
  const mints = {} as Record<AssetSymbol, Address>;

  for (const [index, asset] of ASSETS.entries()) {
    const mint = await generateKeyPairSigner();
    mints[asset.symbol] = mint.address;
    // Price accounts are named by feed, so each market of a wallet needs its own feeds.
    const feedId = new Uint8Array(32).fill(index + 1);
    new DataView(feedId.buffer).setUint16(30, (marketId + 0x0101 * (index + 1)) & 0xffff);
    const [priceAccount] = await findPricePda({ authority: admin.address, feedId });
    const [pool] = await findPoolPda({ market, mint: mint.address });
    const unit = 10n ** BigInt(asset.decimals);

    steps.push(
      {
        label: `Create the ${asset.symbol} mint`,
        instructions: [
          getCreateAccountInstruction({
            payer: admin,
            newAccount: mint,
            lamports: rent,
            space,
            programAddress: TOKEN_PROGRAM_ADDRESS,
          }),
          getInitializeMint2Instruction({
            mint: mint.address,
            decimals: asset.decimals,
            mintAuthority: admin.address,
          }),
        ],
      },
      {
        label: `Publish the first ${asset.symbol} price, ${asset.usd} dollars`,
        instructions: [
          await getCreatePriceInstructionAsync({ authority: admin, feedId, ...quote(asset.usd) }),
        ],
      },
      {
        label: `Create the ${asset.symbol} pool`,
        instructions: [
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
        ],
      },
    );
    pools.push({ symbol: asset.symbol, riskSymbol: asset.riskSymbol, name: asset.name, pool, priceAccount });
  }
  return { market, pools, mints, steps };
}

/** One transaction that refreshes the price of every pool, keeping those not named. */
export async function priceStep(
  authority: TransactionSigner,
  market: MarketSnapshot,
  changes: ReadonlyMap<string, number>,
): Promise<Step> {
  const unknown = [...changes.keys()].find((name) => !market.pools.some((p) => p.config.symbol === name));
  if (unknown) throw new Error(`The market has no pool named ${unknown}.`);
  const instructions = await Promise.all(
    market.pools.map((pool) => {
      const asked = changes.get(pool.config.symbol);
      if (asked === undefined && !pool.quote) {
        throw new Error(`${pool.config.symbol} has no price to republish.`);
      }
      const values =
        asked === undefined
          ? { priceArg: pool.quote!.price, confidence: pool.quote!.confidence, exponent: pool.quote!.exponent }
          : quote(asked);
      return getSetPriceInstructionAsync({
        authority,
        feedId: new Uint8Array(pool.data.priceFeedId),
        ...values,
      });
    }),
  );
  const named = [...changes].map(([symbol, usd]) => `${symbol} at ${usd} dollars`).join(", ");
  return { label: named ? `Publish prices, ${named}` : "Publish the current prices again", instructions };
}

/** Test tokens of every pool for one wallet. Only the admin of the demo mints can. */
export async function tokenStep(
  admin: TransactionSigner,
  market: MarketSnapshot,
  owner: Address,
): Promise<Step> {
  const instructions = await Promise.all(
    market.pools.map(async (pool) => {
      const asset = ASSETS.find((entry) => entry.symbol === pool.config.symbol);
      if (!asset) throw new Error(`${pool.config.symbol} is not a demo asset.`);
      const mint = pool.data.mint;
      const [token] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
      return [
        await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner, mint }),
        getMintToInstruction({
          mint,
          token,
          mintAuthority: admin,
          amount: asset.faucet * 10n ** BigInt(asset.decimals),
        }),
      ];
    }),
  );
  return { label: `Give test tokens to ${owner}`, instructions: instructions.flat() };
}
