// One function per thing a user can do, returning the instructions of a single transaction.
// Nothing here signs or sends.
import { type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";

import { getSetPriceInstructionAsync } from "../generated/demo-oracle/index.ts";
import {
  getBorrowInstruction,
  getCloseBorrowPositionInstruction,
  getCloseLenderPositionInstruction,
  getDepositCollateralInstruction,
  getDepositInstruction,
  getLiquidateInstruction,
  getOpenBorrowPositionInstruction,
  getOpenLenderPositionInstruction,
  getRepayInstruction,
  getWithdrawCollateralInstruction,
  getWithdrawInstruction,
} from "../generated/solend/index.ts";
import type { MarketPool, MarketSnapshot } from "./market.ts";
import type { BorrowRecord, PoolHolding } from "./positions.ts";

export async function depositInstructions(input: {
  owner: TransactionSigner;
  pool: MarketPool;
  holding: PoolHolding;
  amount: bigint;
  minSharesOut: bigint;
}): Promise<Instruction[]> {
  const { owner, pool, holding, amount, minSharesOut } = input;
  const open =
    holding.shares === null
      ? [getOpenLenderPositionInstruction({ owner, pool: pool.address, position: holding.lenderPosition })]
      : [];
  return [
    ...open,
    getDepositInstruction({
      owner,
      pool: pool.address,
      position: holding.lenderPosition,
      mint: pool.data.mint,
      liquidityVault: pool.data.liquidityVault,
      ownerToken: holding.tokenAccount,
      amount,
      minSharesOut,
    }),
  ];
}

export async function withdrawInstructions(input: {
  owner: TransactionSigner;
  pool: MarketPool;
  holding: PoolHolding;
  shares: bigint;
  minAmountOut: bigint;
}): Promise<Instruction[]> {
  const { owner, pool, holding, shares, minAmountOut } = input;
  // An empty position is closed in the same transaction, which refunds its rent.
  const close =
    shares === holding.shares
      ? [getCloseLenderPositionInstruction({ owner, pool: pool.address, position: holding.lenderPosition })]
      : [];
  return [
    await createTokenAccount(owner, pool.data.mint),
    getWithdrawInstruction({
      owner,
      pool: pool.address,
      position: holding.lenderPosition,
      mint: pool.data.mint,
      liquidityVault: pool.data.liquidityVault,
      ownerToken: holding.tokenAccount,
      shares,
      minAmountOut,
    }),
    ...close,
  ];
}

export async function depositCollateralInstructions(input: {
  owner: TransactionSigner;
  collateral: MarketPool;
  debt: MarketPool;
  position: BorrowRecord;
  amount: bigint;
}): Promise<Instruction[]> {
  const { owner, collateral, debt, position, amount } = input;
  const open = position.exists
    ? []
    : [
        getOpenBorrowPositionInstruction({
          owner,
          collateralPool: collateral.address,
          debtPool: debt.address,
          position: position.address,
        }),
      ];
  return [
    ...open,
    getDepositCollateralInstruction({
      owner,
      collateralPool: collateral.address,
      position: position.address,
      mint: collateral.data.mint,
      collateralVault: collateral.data.collateralVault,
      ownerToken: await tokenAccountOf(owner.address, collateral.data.mint),
      amount,
    }),
  ];
}

export async function withdrawCollateralInstructions(input: {
  owner: TransactionSigner;
  market: MarketSnapshot;
  collateral: MarketPool;
  debt: MarketPool;
  position: BorrowRecord;
  amount: bigint;
}): Promise<Instruction[]> {
  const { owner, market, collateral, debt, position, amount } = input;
  const owes = position.scaledDebt > 0n;
  const close =
    !owes && amount === position.collateralAmount
      ? [getCloseBorrowPositionInstruction({ owner, position: position.address })]
      : [];
  return [
    await createTokenAccount(owner, collateral.data.mint),
    getWithdrawCollateralInstruction({
      owner,
      market: market.address,
      collateralPool: collateral.address,
      debtPool: debt.address,
      position: position.address,
      mint: collateral.data.mint,
      collateralVault: collateral.data.collateralVault,
      ownerToken: await tokenAccountOf(owner.address, collateral.data.mint),
      // Without debt the program reads no price, so none is required.
      collateralPrice: owes ? collateral.config.priceAccount : undefined,
      debtPrice: owes ? debt.config.priceAccount : undefined,
      amount,
    }),
    ...close,
  ];
}

export async function borrowInstructions(input: {
  owner: TransactionSigner;
  market: MarketSnapshot;
  collateral: MarketPool;
  debt: MarketPool;
  position: BorrowRecord;
  amount: bigint;
}): Promise<Instruction[]> {
  const { owner, market, collateral, debt, position, amount } = input;
  return [
    await createTokenAccount(owner, debt.data.mint),
    getBorrowInstruction({
      owner,
      market: market.address,
      collateralPool: collateral.address,
      debtPool: debt.address,
      position: position.address,
      mint: debt.data.mint,
      liquidityVault: debt.data.liquidityVault,
      ownerToken: await tokenAccountOf(owner.address, debt.data.mint),
      collateralPrice: collateral.config.priceAccount,
      debtPrice: debt.config.priceAccount,
      amount,
    }),
  ];
}

export async function repayInstructions(input: {
  payer: TransactionSigner;
  debt: MarketPool;
  position: BorrowRecord;
  /** `U64_MAX` repays everything, whatever interest accrues before execution. */
  amount: bigint;
}): Promise<Instruction[]> {
  const { payer, debt, position, amount } = input;
  return [
    getRepayInstruction({
      payer,
      debtPool: debt.address,
      position: position.address,
      mint: debt.data.mint,
      liquidityVault: debt.data.liquidityVault,
      payerToken: await tokenAccountOf(payer.address, debt.data.mint),
      amount,
    }),
  ];
}

export async function liquidateInstructions(input: {
  liquidator: TransactionSigner;
  market: MarketSnapshot;
  collateral: MarketPool;
  debt: MarketPool;
  position: BorrowRecord;
  maxRepay: bigint;
  minCollateralOut: bigint;
}): Promise<Instruction[]> {
  const { liquidator, market, collateral, debt, position, maxRepay, minCollateralOut } = input;
  return [
    await createTokenAccount(liquidator, collateral.data.mint),
    getLiquidateInstruction({
      liquidator,
      market: market.address,
      collateralPool: collateral.address,
      debtPool: debt.address,
      position: position.address,
      collateralMint: collateral.data.mint,
      debtMint: debt.data.mint,
      collateralVault: collateral.data.collateralVault,
      liquidityVault: debt.data.liquidityVault,
      liquidatorDebtToken: await tokenAccountOf(liquidator.address, debt.data.mint),
      liquidatorCollateralToken: await tokenAccountOf(liquidator.address, collateral.data.mint),
      collateralPrice: collateral.config.priceAccount,
      debtPrice: debt.config.priceAccount,
      maxRepay,
      minCollateralOut,
    }),
  ];
}

/** Demo oracle only: the program derives the price account from the signing authority. */
export async function publishPriceInstructions(input: {
  authority: TransactionSigner;
  pool: MarketPool;
  price: bigint;
  confidence: bigint;
  exponent: number;
}): Promise<Instruction[]> {
  const { authority, pool, price, confidence, exponent } = input;
  return [
    await getSetPriceInstructionAsync({
      authority,
      price: pool.config.priceAccount,
      feedId: pool.data.priceFeedId,
      priceArg: price,
      confidence,
      exponent,
    }),
  ];
}

async function tokenAccountOf(owner: Address, mint: Address): Promise<Address> {
  const [found] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return found;
}

function createTokenAccount(owner: TransactionSigner, mint: Address) {
  return getCreateAssociatedTokenIdempotentInstructionAsync({
    payer: owner,
    owner: owner.address,
    mint,
  });
}
