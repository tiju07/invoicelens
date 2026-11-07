import { expect, test } from "@playwright/test";

import { OWNER } from "./global-setup";
import { expectAccessible, expectNoHorizontalScroll, shot } from "./helpers";

for (const path of ["/", "/benchmarks", "/login"]) {
  test(`public page ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectAccessible(page, testInfo, path.replace(/\W/g, "_") || "home");
    await expectNoHorizontalScroll(page);
    await shot(page, testInfo, `${path.replace(/\W/g, "_") || "home"}.png`);
  });
}

test("fits a 320 px screen", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  for (const path of ["/", "/benchmarks", "/login"]) {
    await page.goto(path);
    await expectNoHorizontalScroll(page);
  }
  await page.close();
});

test("owner: models page and dataset export", async ({ page }, testInfo) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/app\//);
  await page.goto("/app/models");
  await expect(page.getByRole("heading", { name: "Models and training data" })).toBeVisible();
  await expectAccessible(page, testInfo, "models");
  await expectNoHorizontalScroll(page);
  await page.goto("/app/redact");
  await expect(page.getByRole("heading", { name: "Redact before you upload" })).toBeVisible();
  await expectAccessible(page, testInfo, "redact");
  await expectNoHorizontalScroll(page);
  await page.goto("/app/models");
  await page.getByRole("button", { name: "Export reviewed invoices" }).click();
  // A fresh owner has no reviewed invoices yet: the API says so and the UI shows it.
  await expect(page.getByText(/No approved, human-reviewed documents yet|Exported/)).toBeVisible();
});

test("signed-out visitors are sent to sign in and back", async ({ page }) => {
  await page.goto("/app/documents");
  await page.waitForURL(/\/login\?next=%2Fapp%2Fdocuments/);
});
