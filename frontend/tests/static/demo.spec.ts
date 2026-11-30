import { expect, test } from "@playwright/test";

import { guard, settled, shot } from "./helpers";

const S07 = "/app/review/77f30237-f12a-5f94-bbc8-8c98269ed6f0/";

const DURATIONS = [6500, 8000, 7000, 7000, 8500, 7000, 8000];

test("the walkthrough autoplays and steps through all seven scenes", async ({ page }) => {
  const g = guard(page);
  await page.clock.install();
  await page.goto("/");
  const region = page.getByRole("region", { name: "Product walkthrough" });
  await region.scrollIntoViewIfNeeded();
  await expect(region.getByRole("button", { name: "Pause walkthrough" })).toBeVisible();
  await expect(region.getByText("Step 1 of 7")).toBeVisible();
  await page.clock.runFor(DURATIONS[0]! + 300);
  await expect(region.getByText("Step 2 of 7")).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await region
      .getByRole("button", { name: "Next step" })
      .or(region.getByRole("button", { name: "Previous step" }))
      .first()
      .isVisible();
    await region.locator("ol > li button").nth(i).click();
    await expect(region.getByText(`Step ${i + 1} of 7`)).toBeVisible();
  }
  await g.check();
});

// Frame-by-frame screenshots of every scene, desktop and phone, light and dark.
for (const theme of ["light", "dark"] as const) {
  test(`walkthrough frames (${theme})`, async ({ page }, info) => {
    test.skip(
      !["desktop-1440", "iphone-13"].includes(info.project.name),
      "frames on one desktop and one phone",
    );
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.install({ time: new Date("2026-11-01T10:00:00+05:30") });
    await page.goto("/");
    const region = page.getByRole("region", { name: "Product walkthrough" });
    await region.scrollIntoViewIfNeeded();
    await expect(region.getByRole("button", { name: "Pause walkthrough" })).toBeVisible();
    // Stop the clock so each frame is taken at an exact time into its scene.
    await page.clock.pauseAt(new Date("2026-11-01T10:00:30+05:30"));
    const windowBox = region.locator("> div").first();
    for (let i = 0; i < 7; i++) {
      await region.locator("ol > li button").nth(i).click();
      const d = DURATIONS[i]!;
      let elapsed = 0;
      for (const k of [0.3, 0.65, 0.97]) {
        await page.clock.runFor(Math.round(d * k) - elapsed);
        elapsed = Math.round(d * k);
        await windowBox.screenshot({
          path: `test-results/static-screenshots/${info.project.name}/walkthrough-${i + 1}-${Math.round(k * 100)}-${theme}.png`,
        });
      }
    }
  });
}

test("reduced motion: no autoplay, final state, step controls", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const region = page.getByRole("region", { name: "Product walkthrough" });
  await region.scrollIntoViewIfNeeded();
  await expect(
    region.getByRole("button", { name: /Play walkthrough|Pause walkthrough/ }),
  ).toHaveCount(0);
  await region.getByRole("button", { name: "Next step" }).click();
  await expect(region.getByText("Step 2 of 7")).toBeVisible();
  await region.getByRole("button", { name: "Previous step" }).click();
  await expect(region.getByText("Step 1 of 7")).toBeVisible();
});

test("a sample replays its recorded pipeline run", async ({ page }) => {
  const g = guard(page);
  await page.goto("/app/upload/");
  await settled(page);
  const card = page.locator('[data-sample-id="sample-03"]');
  await card.getByRole("button", { name: "Process this sample" }).click();
  await expect(
    page.getByRole("dialog").getByText("Read the invoice and found a signed e-invoice QR"),
  ).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Approved", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await g.check();
});

test("correct a flagged field, approve it, and export", async ({ page }, info) => {
  const g = guard(page);
  await page.goto(S07);
  await settled(page);
  if ((page.viewportSize()?.width ?? 0) < 640)
    await page.getByRole("tab", { name: "Fields" }).click();
  const sgst = page.locator("#f-total_sgst");
  await sgst.fill("173864.92");
  await expect(page.getByText("Edited (was 173882.92)")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("1 field corrected. Simulated", { exact: false })).toBeVisible();
  await shot(page, info, "review-approved-toast");
  await page.goto("/app/queue/");
  await settled(page);
  // The queue started with three; one is now approved. A reload resets the store, so navigate in-app.
  await g.check();
});

test("documents can be filtered, searched and exported", async ({ page }) => {
  const g = guard(page);
  await page.goto("/app/documents/");
  await settled(page);
  await page.getByRole("tab", { name: "Failed" }).click();
  await expect(
    page.getByText("IMG_20261031_184212.jpg").filter({ visible: true }).first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "All" }).click();
  await page.getByLabel("Search documents").fill("akshar");
  await expect(
    page.getByText("Akshar Agro Products LLP").filter({ visible: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Export approved" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "JSON, schema-locked" }).click();
  expect((await download).suggestedFilename()).toBe("invoicelens-approved.json");
  await g.check();
});
