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
      await page.getByRole("dialog").getByRole("link", { name: "Review now" }).click();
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

// README hero: a sample goes through the live stages, then a flagged field is fixed and approved.
// The recording is converted to docs/demo.gif with ffmpeg afterwards (see README "Screenshots").
test("hero recording", async ({ browser }) => {
  test.setTimeout(120_000);
  const size = { width: 1280, height: 800 };
  const ctx = await browser.newContext({
    viewport: size,
    colorScheme: "light",
    recordVideo: { dir: "test-results/hero", size },
  });
  const page = await ctx.newPage();
  const sample = sampleNeedingReview();
  const [field] = Object.entries(sample.persistent_misreads)[0] ?? [""];
  const right = String(
    field.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], sample.label),
  );

  await startDemo(page);
  const card = page.locator(`[data-sample-id="${sample.id}"]`);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await card.getByRole("button", { name: "Process this sample" }).click();
  await page.getByRole("dialog").getByText("Ready for review").waitFor();
  await page.waitForTimeout(1200);
  await page.getByRole("dialog").getByRole("link", { name: "Review now" }).click();
  await page.getByRole("form", { name: "Extracted invoice fields" }).waitFor();
  await page.waitForTimeout(2000);
  const input = page.locator(`#f-${field.replace(/\./g, "-")}`).first();
  await input.scrollIntoViewIfNeeded();
  await input.click();
  await input.selectText();
  await input.pressSequentially(right, { delay: 60 });
  await input.blur();
  await page.getByText("No problems").first().waitFor();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Approve" }).click();
  await page.locator("[data-sonner-toast]").getByText("Approved", { exact: true }).waitFor();
  await page.waitForTimeout(1500);
  await ctx.close();
});
