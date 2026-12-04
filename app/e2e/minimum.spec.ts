// A pool raises its smallest debt after a position opened. The views must hold that
// position to the minimum it agreed to, which only the browser shows.
import { generateKeyPairSigner, isAddress, type Instruction, type TransactionSigner } from "@solana/kit";

import { poolConfigOf } from "../scripts/ops/exports.ts";
import { planMarket, priceStep, tokenStep } from "../scripts/ops/market.ts";
import { planRiskUpdates } from "../scripts/ops/risk.ts";
import { depositInstructions } from "../src/chain/actions.ts";
import { fetchMarket } from "../src/chain/market.ts";
import { fetchHoldings } from "../src/chain/positions.ts";
import { send } from "../src/chain/send.ts";
import type { Deployment } from "../src/config/deployment.ts";
import { getUpdateRiskConfigInstruction } from "../src/generated/solend/index.ts";
import { airdrop, localDeployment, rpcOf } from "./chain.ts";
import { choose, connect, expect, fact, submit, test, visit } from "./ui.ts";

const FAUCET = "http://127.0.0.1:8998";

/** A market of its own, so that its parameters can change without touching the shared one. */
async function ownMarket() {
  const local = localDeployment();
  const rpc = rpcOf(local);
  const admin = await generateKeyPairSigner();
  await airdrop(local, admin.address);
  const plan = await planMarket({ rpc, admin, marketId: 0 });
  const deployment: Deployment = { ...local, faucetUrl: FAUCET, market: plan.market, pools: plan.pools };
  const submitAs = (signer: TransactionSigner, instructions: Instruction[]) =>
    send({ deployment, signer, instructions, version: 1 });
  for (const step of plan.steps) await submitAs(admin, step.instructions);
  const read = () => fetchMarket(rpc, deployment);

  async function fund(owner: TransactionSigner["address"]) {
    await airdrop(deployment, owner, 5n);
    await submitAs(admin, (await tokenStep(admin, await read(), owner)).instructions);
  }

  async function lendDollars() {
    const lender = await generateKeyPairSigner();
    await fund(lender.address);
    const market = await read();
    const pool = market.pools.find((entry) => entry.config.symbol === "tUSDC")!;
    const holdings = await fetchHoldings(rpc, market, lender.address);
    const holding = holdings.pools.find((entry) => entry.pool === pool.address)!;
    const amount = 20_000_000_000n;
    await submitAs(lender, await depositInstructions({ owner: lender, pool, holding, amount, minSharesOut: 0n }));
  }

  async function setSmallestDollarDebt(units: bigint) {
    const market = await read();
    const config = poolConfigOf(market);
    config.pools.find((pool) => pool.symbol === "USDC")!.minBorrow = String(units);
    const [update] = planRiskUpdates(market, config);
    await submitAs(admin, [
      getUpdateRiskConfigInstruction({
        authority: admin,
        market: market.address,
        pool: update!.pool.address,
        risk: update!.risk,
      }),
    ]);
  }

  async function setSolPrice(usd: number) {
    await submitAs(admin, (await priceStep(admin, await read(), new Map([["tSOL", usd]]))).instructions);
  }

  await lendDollars();
  return { deployment, fund, setSmallestDollarDebt, setSolPrice };
}

test("holds an open position to the smallest debt it agreed to", async ({ page }) => {
  const market = await ownMarket();
  await page.route("**/deployment.json", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(market.deployment) }),
  );
  // This test is the faucet of its own market.
  await page.route(`${FAUCET}/fund`, async (route) => {
    const { address } = route.request().postDataJSON() as { address: string };
    if (!isAddress(address)) throw new Error("The app asked funds for something else than an address.");
    await market.fund(address);
    await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
  });

  await connect(page);
  await visit(page, "Borrow");
  await page.getByLabel("Collateral to add").fill("20");
  await submit(page, "Review collateral", /Lock 20 tSOL/);
  await choose(page, "Borrow");
  await page.getByLabel("Amount to borrow").fill("1500");
  await submit(page, "Review borrow", /Borrow 1,500 tUSDC/);

  // The smallest debt of the pool goes from 10 to 1,000 dollars, then the price falls.
  await market.setSmallestDollarDebt(1_000_000_000n);
  await market.setSolPrice(92);

  // Held to 10 dollars, this debt is not a small one: half of it may be repaid, not all.
  await visit(page, "Liquidations");
  await expect(page.getByRole("cell", { name: "Liquidatable", exact: true })).toBeVisible();
  await expect(fact(page, "Most you can repay now")).toHaveText(/^750(\.\d+)? tUSDC$/);

  await market.setSolPrice(150);
  await expect(page.getByRole("cell", { name: "Healthy", exact: true })).toBeVisible();

  await visit(page, "Borrow");
  await choose(page, "Repay");
  await page.getByLabel("Amount to repay").fill("1495");
  await page.getByRole("button", { name: "Review repayment" }).click();
  await expect(page.getByText(/This would leave less than 10 tUSDC of debt\./)).toBeVisible();

  // About 900 dollars remain: under the new minimum of the pool, which does not bind here.
  await page.getByLabel("Amount to repay").fill("600");
  await submit(page, "Review repayment", /Repay 600 tUSDC/);
  await expect(fact(page, "Debt")).toHaveText(/^900(\.\d+)? tUSDC$/);
});
