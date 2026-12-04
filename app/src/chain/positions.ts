// What one wallet holds in the market, and every borrow position anyone has opened.
import {
  fetchEncodedAccounts,
  getBase58Decoder,
  getBase64Encoder,
  type Address,
  type GetBalanceApi,
  type GetMultipleAccountsApi,
  type GetProgramAccountsApi,
  type MaybeEncodedAccount,
  type Rpc,
} from "@solana/kit";
import { findAssociatedTokenPda, getTokenDecoder, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";

import {
  findCloseLenderPositionPositionPda as findLenderPositionPda,
  findPositionPda as findBorrowPositionPda,
  getBorrowPositionDecoder,
  getBorrowPositionDiscriminatorBytes,
  getBorrowPositionSize,
  getLenderPositionDecoder,
  getLenderPositionDiscriminatorBytes,
  SOLEND_PROGRAM_ADDRESS,
} from "../generated/solend/index.ts";
import { programData, type MarketPool, type MarketSnapshot } from "./market.ts";

export interface PoolHolding {
  pool: Address;
  tokenAccount: Address;
  walletBalance: bigint;
  lenderPosition: Address;
  /** Null until the wallet has opened a lender position. */
  shares: bigint | null;
}

export interface BorrowRecord {
  address: Address;
  owner: Address;
  collateralPool: Address;
  debtPool: Address;
  collateralAmount: bigint;
  scaledDebt: bigint;
  /** The pool minimum in force at the last borrow. */
  agreedMinBorrow: bigint;
  exists: boolean;
}

export interface Holdings {
  lamports: bigint;
  pools: PoolHolding[];
  /** One entry per allowed pair of pools, opened or not. */
  borrows: BorrowRecord[];
}

/** Pairs the program can open: a collateral asset and a different asset to borrow. */
export function borrowPairs(pools: MarketPool[]): [MarketPool, MarketPool][] {
  return pools
    .filter((pool) => pool.data.risk.liquidationThresholdBps > 0)
    .flatMap((collateral) =>
      pools
        .filter((debt) => debt.address !== collateral.address)
        .map((debt): [MarketPool, MarketPool] => [collateral, debt]),
    );
}

export async function fetchHoldings(
  rpc: Rpc<GetMultipleAccountsApi & GetBalanceApi>,
  market: MarketSnapshot,
  owner: Address,
): Promise<Holdings> {
  const lenders = await Promise.all(
    market.pools.map(async (pool) => {
      const [tokenAccount] = await findAssociatedTokenPda({
        owner,
        mint: pool.data.mint,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
      });
      const [lenderPosition] = await findLenderPositionPda({ pool: pool.address, owner });
      return { pool: pool.address, tokenAccount, lenderPosition };
    }),
  );
  const pairs = await Promise.all(
    borrowPairs(market.pools).map(async ([collateral, debt]) => {
      const [address] = await findBorrowPositionPda({
        collateralPool: collateral.address,
        debtPool: debt.address,
        owner,
      });
      return { address, collateralPool: collateral.address, debtPool: debt.address };
    }),
  );

  const [balance, accounts] = await Promise.all([
    rpc.getBalance(owner, { commitment: "confirmed" }).send(),
    fetchEncodedAccounts(
      rpc,
      [
        ...lenders.flatMap((entry) => [entry.tokenAccount, entry.lenderPosition]),
        ...pairs.map((pair) => pair.address),
      ],
      { commitment: "confirmed" },
    ),
  ]);

  const pools = lenders.map((entry, index): PoolHolding => {
    const token = accounts[index * 2];
    const position = accounts[index * 2 + 1];
    return {
      ...entry,
      walletBalance: tokenBalance(token),
      shares: position?.exists
        ? getLenderPositionDecoder().decode(
            programData(position, getLenderPositionDiscriminatorBytes(), "lender position"),
          ).shares
        : null,
    };
  });
  const borrows = pairs.map((pair, index): BorrowRecord => {
    const account = accounts[lenders.length * 2 + index];
    if (!account?.exists) {
      return { ...pair, owner, collateralAmount: 0n, scaledDebt: 0n, agreedMinBorrow: 0n, exists: false };
    }
    return decodeBorrow(account);
  });

  return { lamports: balance.value, pools, borrows };
}

export async function fetchBorrowRecords(
  rpc: Rpc<GetProgramAccountsApi>,
  market: Address,
): Promise<BorrowRecord[]> {
  const base58 = (bytes: Parameters<ReturnType<typeof getBase58Decoder>["decode"]>[0]) =>
    getBase58Decoder().decode(bytes) as never;
  const found = await rpc
    .getProgramAccounts(SOLEND_PROGRAM_ADDRESS, {
      commitment: "confirmed",
      encoding: "base64",
      filters: [
        { dataSize: BigInt(getBorrowPositionSize()) },
        {
          memcmp: {
            offset: 0n,
            bytes: base58(getBorrowPositionDiscriminatorBytes()),
            encoding: "base58",
          },
        },
        // The market is the first field after the discriminator.
        { memcmp: { offset: 8n, bytes: market as string as never, encoding: "base58" } },
      ],
    })
    .send();
  return found.map(({ pubkey, account }) => {
    const data = getBase64Encoder().encode(account.data[0]);
    const position = getBorrowPositionDecoder().decode(data);
    return { address: pubkey, ...fields(position), exists: true };
  });
}

function decodeBorrow(account: MaybeEncodedAccount): BorrowRecord {
  const data = programData(account, getBorrowPositionDiscriminatorBytes(), "borrow position");
  return { address: account.address, ...fields(getBorrowPositionDecoder().decode(data)), exists: true };
}

function fields(position: ReturnType<ReturnType<typeof getBorrowPositionDecoder>["decode"]>) {
  return {
    owner: position.owner,
    collateralPool: position.collateralPool,
    debtPool: position.debtPool,
    collateralAmount: position.collateralAmount,
    scaledDebt: position.scaledDebt,
    agreedMinBorrow: position.agreedMinBorrow,
  };
}

function tokenBalance(account: MaybeEncodedAccount | undefined): bigint {
  if (!account?.exists || account.programAddress !== TOKEN_PROGRAM_ADDRESS) return 0n;
  return getTokenDecoder().decode(account.data).amount;
}
