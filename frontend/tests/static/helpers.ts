import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { mkdirSync } from "node:fs";

export const ABOUT_ME_URL = "https://tiju-lukose.pages.dev/";

/** Every route of the static site, with a stable name for screenshots. */
export const ROUTES = [
  { name: "landing", path: "/" },
  { name: "documents", path: "/app/documents/" },
  { name: "queue", path: "/app/queue/" },
  { name: "upload", path: "/app/upload/" },
  { name: "review", path: "/app/review/77f30237-f12a-5f94-bbc8-8c98269ed6f0/" },
  { name: "review-approved", path: "/app/review/77b698ba-2165-5664-9306-de1c92ca25d5/" },
  { name: "review-empty", path: "/app/review/cffb23e4-c29d-5e67-ad98-0f3120bc5da6/" },
  { name: "review-failed", path: "/app/review/5b0f3c64-1d7e-5f8a-9c2b-7e41d0a6f913/" },
  { name: "redact", path: "/app/redact/" },
  { name: "models", path: "/app/models/" },
  { name: "benchmarks", path: "/benchmarks/" },
  { name: "login", path: "/login/" },
  { name: "signup", path: "/signup/" },
  { name: "not-found", path: "/no-such-page/" },
] as const;

/**
 * Fails the test on any request that is not a same-origin static asset, and on console errors.
 * Call before the first navigation.
 */
export function guard(page: Page) {
  const offsite: string[] = [];
  const errors: string[] = [];
  // The preview server sends the production Content-Security-Policy; any violation fails the test.
  void page.addInitScript(() =>
    document.addEventListener("securitypolicyviolation", (e) =>
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}`),
    ),
  );
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== new URL(page.url() === "about:blank" ? req.url() : page.url()).origin)
      offsite.push(req.url());
    else if (url.pathname.startsWith("/api/")) offsite.push(req.url());
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return {
    offsite,
    errors,
    async check() {
      expect(offsite, "requests to other origins or to /api").toEqual([]);
      expect(
        errors.filter((e) => !e.includes("404 (Not Found)")),
        "console errors",
      ).toEqual([]);
    },
  };
}

export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme });
}

/** Zero serious or critical axe violations. */
export async function expectAccessible(page: Page, testInfo: TestInfo, name: string) {
  // The walkthrough window is decorative (aria-hidden and inert, with an accessible step list
  // beside it); its mid-animation opacity would otherwise be flagged as low contrast.
  const results = await new AxeBuilder({ page })
    .exclude("[inert]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  if (bad.length)
    await testInfo.attach(`axe-${name}.json`, {
      body: JSON.stringify(bad, null, 2),
      contentType: "application/json",
    });
  expect(
    bad.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`),
  ).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Saves a PNG under test-results/static/screenshots/<project>/ (kept between runs). */
export async function shot(page: Page, testInfo: TestInfo, name: string, fullPage = false) {
  const dir = `test-results/static-screenshots/${testInfo.project.name}`;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage });
}

/** Wait until fixture data is on screen (skeletons gone). */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}
