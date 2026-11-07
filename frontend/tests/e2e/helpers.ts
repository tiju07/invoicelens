import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";

type Sample = {
  id: string;
  label: Record<string, unknown> & { invoice_number: string };
  persistent_misreads: Record<string, string>;
  first_pass_misreads: Record<string, string>;
};

export const SAMPLES: Sample[] = JSON.parse(
  readFileSync("../backend/app/samples/samples.json", "utf8"),
);

export function sampleNeedingReview(): Sample {
  const s = SAMPLES.find((x) => Object.keys(x.persistent_misreads).length > 0);
  if (!s) throw new Error("No sample with a persistent misread");
  return s;
}

export async function startDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL(/\/app\//);
}

/** Zero serious or critical axe violations. */
export async function expectAccessible(page: Page, testInfo: TestInfo, name: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  await testInfo.attach(`axe-${name}.json`, {
    body: JSON.stringify(results.violations, null, 2),
    contentType: "application/json",
  });
  expect(bad.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

/** No horizontal page scroll (checked at every device width). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function shot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: false }),
    contentType: "image/png",
  });
}
