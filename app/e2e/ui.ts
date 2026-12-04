// What the browser journeys share: the market they load and the gestures of a user.
import { expect, test as base, type Page } from "@playwright/test";

export { expect };

export const test = base.extend<{ errors: string[] }>({
  page: async ({ page }, provide) => {
    // The app reads its market at run time: hand it the one the setup created.
    await page.route("**/deployment.json", (route) =>
      route.fulfill({ contentType: "application/json", body: process.env.E2E_DEPLOYMENT! }),
    );
    await provide(page);
  },
  errors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await provide(errors);
      expect(errors, "no error may reach the console").toEqual([]);
    },
    { auto: true },
  ],
});

export const fact = (page: Page, label: string) =>
  page.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]");

export const choose = (page: Page, action: string) =>
  page.locator("fieldset").getByText(action, { exact: true }).click();

export const visit = (page: Page, view: string) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: view }).click();

export async function connect(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Use a temporary test wallet" }).click();
  await page.getByRole("button", { name: "Get test funds" }).click();
  await expect(fact(page, "In your wallet")).toHaveText("200 tSOL");
  await page.keyboard.press("Escape");
}

/** Review, read the summary, sign, wait for the confirmation. */
export async function submit(page: Page, review: string, statement: RegExp) {
  await page.getByRole("button", { name: review }).click();
  const panel = page.getByRole("group", { name: "Check before you sign" });
  await expect(panel).toContainText(statement);
  await expect(panel).toContainText("Succeeded");
  await panel.getByRole("button", { name: "Sign and send" }).click();
  await expect(page.getByText("Transaction confirmed.")).toBeVisible();
}
