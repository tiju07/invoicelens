import { test } from "@playwright/test";
import { mkdirSync } from "node:fs";

import { sampleNeedingReview, startDemo } from "./helpers";

// Documentation screenshots: SCREENSHOTS=1 pnpm exec playwright test screenshots --project=desktop-1440
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate docs/screenshots");

const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
];

for (const scheme of ["light", "dark"] as const) {
  test(`review screen, ${scheme}`, async ({ browser }) => {
    test.setTimeout(240_000);
    mkdirSync("../docs/screenshots", { recursive: true });
    for (const size of SIZES) {
      const ctx = await browser.newContext({
        viewport: size,
        colorScheme: scheme,
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await startDemo(page);
      const sample = sampleNeedingReview();
      const card = page.locator(`[data-sample-id="${sample.id}"]`);
      await card.getByRole("button", { name: "Process this sample" }).click();
      await card.getByRole("link", { name: "Review now" }).click();
      await page.waitForURL(/\/app\/review\//);
      await page.getByRole("form", { name: "Extracted invoice fields" }).waitFor();
      await page.waitForTimeout(800);
      await page.screenshot({ path: `../docs/screenshots/review-${size.name}-${scheme}.png` });
      if (size.name === "phone") {
        for (const tab of ["Invoice", "Checks"]) {
          await page.getByRole("tab", { name: new RegExp(tab) }).click();
          await page.waitForTimeout(800);
          await page.screenshot({
            path: `../docs/screenshots/review-phone-${tab.toLowerCase()}-${scheme}.png`,
          });
        }
      }
      if (size.name === "desktop") {
        await page.goto("/");
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `../docs/screenshots/landing-${scheme}.png` });
        await page.goto("/app/upload");
        await page.waitForTimeout(800);
        await page.screenshot({ path: `../docs/screenshots/upload-${scheme}.png` });
      }
      await ctx.close();
    }
  });
}
