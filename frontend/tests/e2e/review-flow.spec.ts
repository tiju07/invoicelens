import { expect, test } from "@playwright/test";

import {
  expectAccessible,
  expectNoHorizontalScroll,
  sampleNeedingReview,
  shot,
  startDemo,
} from "./helpers";

test("demo: sample -> live stages -> fix flagged field -> approve -> export", async ({
  page,
}, testInfo) => {
  const sample = sampleNeedingReview();
  const [field, wrongValue] = Object.entries(sample.persistent_misreads)[0] ?? ["", ""];
  const right = String(
    field.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], sample.label),
  );

  await startDemo(page);
  await expect(page.getByText("This is a private demo")).toBeVisible();
  await expectAccessible(page, testInfo, "upload");
  await expectNoHorizontalScroll(page);

  const card = page.locator(`[data-sample-id="${sample.id}"]`);
  await card.scrollIntoViewIfNeeded();
  await card.getByRole("button", { name: "Process this sample" }).click();
  await expect(
    page.getByRole("dialog").getByRole("list", { name: "Processing steps" }),
  ).toContainText("Checked");
  await expect(page.getByRole("dialog").getByText("Ready for review")).toBeVisible();
  await shot(page, testInfo, "stages.png");
  await page.getByRole("dialog").getByRole("link", { name: "Review now" }).click();

  await page.waitForURL(/\/app\/review\//);
  const isPhone = (page.viewportSize()?.width ?? 1440) < 640;
  if (isPhone) await page.getByRole("tab", { name: /Checks/ }).click();
  await expect(page.getByText(/problem/).first()).toBeVisible();
  await expectAccessible(page, testInfo, "review");
  await expectNoHorizontalScroll(page);
  await shot(page, testInfo, "review.png");

  if (isPhone) await page.getByRole("tab", { name: "Fields" }).click();
  const input = page.locator(`#f-${field.replace(/\./g, "-")}`).first();
  await expect(input).toHaveValue(wrongValue);
  await input.fill(right);
  await input.blur();
  if (isPhone) await page.getByRole("tab", { name: /Checks/ }).click();
  await expect(page.getByText("No problems").first()).toBeVisible();

  await page.getByRole("button", { name: "Approve" }).click();
  // The status badge flips optimistically; the toast only appears once the server has saved it.
  await expect(
    page.locator("[data-sonner-toast]").getByText("Approved", { exact: true }),
  ).toBeVisible();

  const docId = page.url().split("/").pop() ?? "";
  const csv = await page.request.get(`/api/exports/${docId}?format=csv`);
  expect(csv.ok()).toBeTruthy();
  expect(await csv.text()).toContain(sample.label.invoice_number);
});

test("queue: least confident first, start reviewing", async ({ page }, testInfo) => {
  const sample = sampleNeedingReview();
  await startDemo(page);
  const card = page.locator(`[data-sample-id="${sample.id}"]`);
  await card.getByRole("button", { name: "Process this sample" }).click();
  await expect(page.getByRole("dialog").getByText("Ready for review")).toBeVisible();

  await page.goto("/app/queue");
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  await expectAccessible(page, testInfo, "queue");
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Start reviewing" }).click();
  await page.waitForURL(/\/app\/review\//);

  await page.goto("/app/documents");
  await expect(page.locator('a[href^="/app/review/"]:visible').first()).toBeVisible();
  await expectAccessible(page, testInfo, "documents");
  await expectNoHorizontalScroll(page);
  await shot(page, testInfo, "documents.png");
});
