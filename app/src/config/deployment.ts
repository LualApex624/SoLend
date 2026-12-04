// Which market the app talks to. Read at run time from `deployment.json`, so the same
// build serves localnet and Devnet. Mainnet is refused twice: here and by genesis hash.
import { isAddress, type Address } from "@solana/kit";
import { AppError } from "../appError.ts";

const MAINNET_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKGLpA5E8Kd5H";
const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const TESTNET_GENESIS_HASH = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";
const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

export type Cluster = "localnet" | "devnet";

export interface DeployedPool {
  symbol: string;
  name: string;
  pool: Address;
  priceAccount: Address;
  /** Name of the same asset in the risk report. */
  riskSymbol?: string;
}

export interface Deployment {
  cluster: Cluster;
  rpcUrl: string;
  rpcSubscriptionsUrl: string;
  market: Address;
  pools: DeployedPool[];
  /** Hands out test tokens. Only the localnet script provides one. */
  faucetUrl?: string;
}

export function parseDeployment(input: unknown): Deployment {
  const data = record(input, "file");
  const cluster = data.cluster;
  if (cluster !== "localnet" && cluster !== "devnet") {
    refuse("cluster must be localnet or devnet");
  }
  const rpcUrl = url(data.rpcUrl, "rpcUrl", ["http:", "https:"]);
  const rpcSubscriptionsUrl = url(data.rpcSubscriptionsUrl, "rpcSubscriptionsUrl", ["ws:", "wss:"]);
  const faucetUrl =
    data.faucetUrl === undefined ? undefined : url(data.faucetUrl, "faucetUrl", ["http:"]);
  if (cluster === "localnet") {
    for (const target of [rpcUrl, rpcSubscriptionsUrl, faucetUrl]) {
      if (target && !LOCAL_HOSTS.includes(new URL(target).hostname)) {
        refuse("localnet must use this machine");
      }
    }
  } else if (faucetUrl) {
    refuse("a faucet exists on localnet only");
  }
  if (!Array.isArray(data.pools) || data.pools.length === 0) refuse("pools must be a non empty list");

  return {
    cluster,
    rpcUrl,
    rpcSubscriptionsUrl,
    faucetUrl,
    market: address(data.market, "market"),
    pools: data.pools.map((entry: unknown, index: number) => {
      const pool = record(entry, `pools[${index}]`);
      return {
        symbol: text(pool.symbol, "symbol"),
        name: text(pool.name, "name"),
        pool: address(pool.pool, "pool"),
        priceAccount: address(pool.priceAccount, "priceAccount"),
        riskSymbol: pool.riskSymbol === undefined ? undefined : text(pool.riskSymbol, "riskSymbol"),
      };
    }),
  };
}

export function assertAllowedGenesis(genesisHash: string, cluster: Cluster): void {
  if (genesisHash === MAINNET_GENESIS_HASH) {
    throw new AppError("This RPC endpoint serves mainnet. SoLend is unaudited and refuses to use it.");
  }
  if (cluster === "devnet" && genesisHash !== DEVNET_GENESIS_HASH) {
    throw new AppError("This RPC endpoint is not Devnet, although the deployment file says so.");
  }
  if (cluster === "localnet" && [DEVNET_GENESIS_HASH, TESTNET_GENESIS_HASH].includes(genesisHash)) {
    throw new AppError("This RPC endpoint serves a public network, not a local one.");
  }
}

function refuse(reason: string): never {
  throw new AppError(`Invalid deployment: ${reason}.`);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) refuse(`${field} must be an object`);
  return value as Record<string, unknown>;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 40) {
    refuse(`${field} must be a short text`);
  }
  return value;
}

function address(value: unknown, field: string): Address {
  if (typeof value !== "string" || !isAddress(value)) refuse(`${field} must be an address`);
  return value;
}

function url(value: unknown, field: string, protocols: string[]): string {
  if (typeof value !== "string" || !URL.canParse(value)) refuse(`${field} must be a URL`);
  if (!protocols.includes(new URL(value).protocol)) refuse(`${field} has an unsupported protocol`);
  return value;
}
