// The user journeys, in a browser, against real programs on a local validator.
import AxeBuilder from "@axe-core/playwright";

import { choose, connect, expect, fact, submit, test, visit } from "./ui.ts";

const VIEWS = ["markets", "borrow", "liquidations", "risk"] as const;

test("supplies to a pool and takes everything back", async ({ page }) => {
  await connect(page);
  await page.getByLabel("Amount to supply").fill("5");
  await submit(page, "Review supply", /Supply 5 tSOL to the pool/);
  await expect(fact(page, "In your wallet")).toHaveText("195 tSOL");

  await choose(page, "Withdraw");
  await page.getByRole("button", { name: "Max" }).click();
  await submit(page, "Review withdrawal", /Withdraw .* tSOL from the pool/);
  await expect(fact(page, "You supplied")).toHaveText("0 tSOL");
});

test("explains why an amount is refused before asking for a signature", async ({ page }) => {
  await connect(page);
  const amount = page.getByLabel("Amount to supply");
  await amount.fill("abc");
  await page.getByRole("button", { name: "Review supply" }).click();
  await expect(page.getByText("Use digits and a decimal point only.")).toBeVisible();
  await expect(amount).toHaveAttribute("aria-invalid", "true");

  await amount.fill("100000");
  await amount.press("Enter");
  await expect(page.getByText("You only hold 200 tSOL.")).toBeVisible();
});

test("borrows, repays with Max after interest accrued, and leaves", async ({ page }) => {
  await connect(page);
  await visit(page, "Borrow");
  await page.getByLabel("Collateral to add").fill("20");
  await submit(page, "Review collateral", /Lock 20 tSOL/);

  await choose(page, "Borrow");
  await page.getByLabel("Amount to borrow").fill("2500");
  await page.getByRole("button", { name: "Review borrow" }).click();
  await expect(page.getByText(/You can borrow .* at most\./)).toBeVisible();
  await page.getByLabel("Amount to borrow").fill("1500");
  await submit(page, "Review borrow", /Borrow 1,500 tUSDC/);
  await expect(page.getByText("1.59", { exact: true })).toBeVisible();
  await expect(page.getByText(/tSOL can fall 37\.\d\d% before/)).toBeVisible();

  await choose(page, "Repay");
  await page.getByRole("button", { name: "Max" }).click();
  // The market refreshes every 10 seconds: the debt Max wrote is now too small.
  await page.waitForTimeout(12_000);
  await submit(page, "Review repayment", /Repay the whole debt/);
  await expect(fact(page, "Debt")).toHaveText("0 tUSDC");

  await choose(page, "Withdraw collateral");
  await page.getByRole("button", { name: "Max" }).click();
  await submit(page, "Review withdrawal", /Withdraw 20 tSOL of collateral/);
  await expect(fact(page, "Collateral")).toHaveText("0 tSOL");
});

test("liquidates a position once the price has fallen", async ({ page }) => {
  await connect(page);
  await visit(page, "Liquidations");
  await expect(page.getByText("This position is healthy, so it cannot be liquidated.")).toBeVisible();

  await page.getByLabel("New price in US dollars").fill("120");
  await page.getByRole("button", { name: "Publish test price" }).click();
  await expect(page.getByRole("cell", { name: "Liquidatable", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Max" }).click();
  await submit(page, "Review liquidation", /another borrower’s tUSDC debt/);
  await expect(page.getByRole("cell", { name: "Liquidatable", exact: true })).toHaveCount(0);

  await page.getByLabel("New price in US dollars").fill("150");
  await page.getByRole("button", { name: "Publish test price" }).click();
  await expect(page.getByText("tSOL is now priced at $150.")).toBeVisible();
});

test("labels the risk figures as synthetic and shows live exposure", async ({ page }) => {
  await page.goto("/#risk");
  await expect(page.getByText("The figures below come from synthetic data.")).toBeVisible();
  await expect(page.getByText(/of debt in \d+ positions?/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Parameters on chain and proposed" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`has no accessibility violation in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await connect(page);
    for (const view of VIEWS) {
      await page.goto(`/#${view}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText(/^Reading/)).toHaveCount(0);
      const result = await new AxeBuilder({ page }).analyze();
      const found = result.violations.map((v) => `${view}: ${v.id} ${v.nodes[0]?.target.join(" ")}`);
      expect(found).toEqual([]);
    }
  });
}

test("fits a narrow phone and stays usable by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await connect(page);
  for (const view of VIEWS) {
    await page.goto(`/#${view}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Reading/)).toHaveCount(0);
    const overflow = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth - 15;
      return [...document.querySelectorAll("main *")]
        .filter((e) => !e.closest(".overflow-x-auto") && !e.closest(".sr-only, [class*='sr-only']"))
        .filter((e) => e.getBoundingClientRect().right > limit + 0.5)
        .map((e) => `${e.tagName} ${e.textContent?.slice(0, 40)}`);
    });
    expect(overflow, view).toEqual([]);
  }

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Markets" })).toBeVisible();
  // The amount field draws its focus ring on the surrounding box.
  const amount = page.getByLabel("Amount to supply");
  await amount.focus();
  await expect(amount.locator("xpath=..")).toHaveCSS("outline-style", "solid");
  await amount.blur();
  await page.goto("/#markets");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Markets" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("ships a content policy that only runs its own scripts", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    /script-src 'self';/,
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
