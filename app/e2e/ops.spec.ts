// The operator's commands against real programs on the local validator of the setup.
import { expect, test } from "@playwright/test";
import {
  airdropFactory,
  createNoopSigner,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  generateKeyPairSigner,
  lamports,
  type TransactionSigner,
} from "@solana/kit";

import { poolConfigOf, positionsOf } from "../scripts/ops/exports.ts";
import { checkedRpc } from "../scripts/ops/guard.ts";
import { planMarket, priceStep, tokenStep } from "../scripts/ops/market.ts";
import { planPause } from "../scripts/ops/pause.ts";
import { planRiskUpdates } from "../scripts/ops/risk.ts";
import { execute, type Step } from "../scripts/ops/run.ts";
import { fetchMarket } from "../src/chain/market.ts";
import { fetchBorrowRecords, fetchHoldings } from "../src/chain/positions.ts";
import { parseDeployment, type Deployment } from "../src/config/deployment.ts";
import { getSetPauseInstruction, getUpdateRiskConfigInstruction } from "../src/generated/solend/index.ts";

async function funded(deployment: Deployment) {
  const signer = await generateKeyPairSigner();
  const rpc = createSolanaRpc(deployment.rpcUrl);
  const rpcSubscriptions = createSolanaRpcSubscriptions(deployment.rpcSubscriptionsUrl);
  await airdropFactory({ rpc, rpcSubscriptions } as never)({
    recipientAddress: signer.address,
    lamports: lamports(20_000_000_000n),
    commitment: "confirmed",
  });
  return signer;
}

test("creates a market, exports it and updates its risk only when confirmed", async () => {
  const local = parseDeployment(JSON.parse(process.env.E2E_DEPLOYMENT!));
  const rpc = await checkedRpc(local);
  const admin = await funded(local);
  const plan = await planMarket({ rpc, admin, marketId: 0 });
  const deployment: Deployment = { ...local, market: plan.market, pools: plan.pools };
  const run = (signer: TransactionSigner, steps: Step[], send: boolean, independent = true) =>
    execute({ deployment, rpc, signer, steps, send, independent, confirm: async () => true, log: () => {} });

  expect(await run(admin, plan.steps, true, false)).toHaveLength(plan.steps.length);

  const market = await fetchMarket(rpc, deployment);
  const wanted = poolConfigOf(market);
  expect(wanted.pools.map((pool) => pool.symbol)).toEqual(["SOL", "mSOL", "USDC"]);
  expect(positionsOf(market, await fetchBorrowRecords(rpc, market.address)).positions).toEqual([]);
  Object.assign(wanted.pools[0]!, { ltvBps: 6700, liquidationThresholdBps: 7700 });
  const [update] = planRiskUpdates(market, wanted);
  const steps = (by: TransactionSigner): Step[] => [
    {
      label: "Update the risk parameters of SOL",
      instructions: [
        getUpdateRiskConfigInstruction({
          authority: by,
          market: market.address,
          pool: update!.pool.address,
          risk: update!.risk,
        }),
      ],
    },
  ];
  const ltv = async () => (await fetchMarket(rpc, deployment)).pools[0]!.data.risk.ltvBps;

  // A dry run needs no key and changes nothing.
  const observer = createNoopSigner(admin.address);
  expect(await run(observer, steps(observer), false)).toEqual([]);
  expect(await ltv()).toBe(7000);

  const stranger = await funded(local);
  await expect(run(stranger, steps(stranger), true)).rejects.toThrow();
  expect(await ltv()).toBe(7000);

  expect(await run(admin, steps(admin), true)).toHaveLength(1);
  expect(await ltv()).toBe(6700);
  const after = poolConfigOf(await fetchMarket(rpc, deployment)).pools[0]!;
  expect(after.lastThresholdDecreaseAt).toBeGreaterThan(0);

  const pauses = planPause(await fetchMarket(rpc, deployment), { block: "borrow", pool: "tSOL" });
  const pause: Step = {
    label: "Block borrowing in tSOL",
    instructions: [
      getSetPauseInstruction({
        authority: admin,
        market: market.address,
        pool: pauses[0]!.pool.address,
        flags: pauses[0]!.after,
      }),
    ],
  };
  expect(await run(admin, [pause], true)).toHaveLength(1);
  expect((await fetchMarket(rpc, deployment)).pools[0]!.data.paused).toBe(4);

  const prices = await priceStep(admin, await fetchMarket(rpc, deployment), new Map([["tSOL", 120]]));
  expect(await run(admin, [prices], true)).toHaveLength(1);
  expect((await fetchMarket(rpc, deployment)).pools[0]!.quote!.price).toBe(12_000_000_000n);

  const guest = await generateKeyPairSigner();
  const tokens = await tokenStep(admin, await fetchMarket(rpc, deployment), guest.address);
  await run(admin, [tokens], true);
  const holdings = await fetchHoldings(rpc, await fetchMarket(rpc, deployment), guest.address);
  expect(holdings.pools[0]!.walletBalance).toBe(200n * 1_000_000_000n);
});
