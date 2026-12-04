// Reads the market, its pools and their prices in one pass, checking owners before decoding.
import {
  address,
  fetchEncodedAccounts,
  type Address,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type MaybeEncodedAccount,
  type ReadonlyUint8Array,
  type Rpc,
} from "@solana/kit";

import type { Deployment, DeployedPool } from "../config/deployment.ts";
import {
  getMarketDecoder,
  getMarketDiscriminatorBytes,
  getPoolDecoder,
  getPoolDiscriminatorBytes,
  SOLEND_PROGRAM_ADDRESS,
  type Market,
  type Pool,
} from "../generated/solend/index.ts";
import { priceFromOracle, type Asset } from "../math/health.ts";
import { checkQuote, type QuoteStatus } from "../math/oracle.ts";
import { decodeClockTime, decodePriceUpdate, type PriceUpdate } from "./oracleAccount.ts";
import { AppError } from "../appError.ts";

const CLOCK_SYSVAR = address("SysvarC1ock11111111111111111111111111111111");
const DEFAULT_PUBKEY = address("11111111111111111111111111111111");

export type PriceStatus = QuoteStatus | "missing" | "wrong-account";

export interface MarketPool {
  config: DeployedPool;
  address: Address;
  data: Pool;
  quote: PriceUpdate | null;
  priceStatus: PriceStatus;
  /** Present whenever a figure can be computed, even from an old price. */
  asset: Asset | null;
}

export interface MarketSnapshot {
  /** Chain time of the read, the only clock the program knows. */
  now: bigint;
  address: Address;
  data: Market;
  pools: MarketPool[];
}

type ReadApi = GetMultipleAccountsApi & GetAccountInfoApi;

export async function fetchMarket(
  rpc: Rpc<ReadApi>,
  deployment: Deployment,
): Promise<MarketSnapshot> {
  const addresses = [
    CLOCK_SYSVAR,
    deployment.market,
    ...deployment.pools.flatMap((pool) => [pool.pool, pool.priceAccount]),
  ];
  const [clock, marketAccount, ...rest] = await fetchEncodedAccounts(rpc, addresses, {
    commitment: "confirmed",
  });
  if (!clock?.exists) throw new AppError("The network did not return its clock.");
  const now = decodeClockTime(clock.data);
  const market = getMarketDecoder().decode(
    programData(marketAccount, getMarketDiscriminatorBytes(), "market"),
  );

  const pools = deployment.pools.map((config, index): MarketPool => {
    const account = rest[index * 2];
    const data = getPoolDecoder().decode(
      programData(account, getPoolDiscriminatorBytes(), `${config.symbol} pool`),
    );
    if (data.market !== deployment.market) {
      throw new AppError(`The ${config.symbol} pool belongs to another market.`);
    }
    return { config, address: config.pool, data, ...readPrice(rest[index * 2 + 1], market, data, now) };
  });

  return { now, address: deployment.market, data: market, pools };
}

/** Account bytes, only if the lending program owns them and they have the expected type. */
export function programData(
  account: MaybeEncodedAccount | undefined,
  discriminator: ReadonlyUint8Array,
  label: string,
): ReadonlyUint8Array {
  if (!account?.exists) throw new AppError(`The ${label} account does not exist on this network.`);
  const typed = discriminator.every((byte, index) => account.data[index] === byte);
  if (account.programAddress !== SOLEND_PROGRAM_ADDRESS || !typed) {
    throw new AppError(`The ${label} account is not what the deployment file claims.`);
  }
  return account.data;
}

function readPrice(
  account: MaybeEncodedAccount | undefined,
  market: Market,
  pool: Pool,
  now: bigint,
): Pick<MarketPool, "quote" | "priceStatus" | "asset"> {
  const refused = (priceStatus: PriceStatus) => ({ quote: null, priceStatus, asset: null });
  if (!account?.exists) return refused("missing");
  const pinned = pool.priceAccount === DEFAULT_PUBKEY || pool.priceAccount === account.address;
  if (account.programAddress !== market.oracleProgram || !pinned) return refused("wrong-account");

  const quote = decodePriceUpdate(account.data);
  if (!quote.feedId.every((byte, index) => byte === pool.priceFeedId[index])) {
    return refused("wrong-account");
  }
  const priceStatus = checkQuote(quote, pool.risk, now);
  const usable = quote.price > 0n && quote.exponent >= -18 && quote.exponent <= 12;
  const asset = usable
    ? {
        price: priceFromOracle(quote.price, quote.confidence, quote.exponent),
        decimals: pool.decimals,
      }
    : null;
  return { quote, priceStatus, asset };
}
