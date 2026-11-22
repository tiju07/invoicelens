import { expect, test } from "@playwright/test";

import {
  ABOUT_ME_URL,
  ROUTES,
  expectAccessible,
  expectNoHorizontalScroll,
  guard,
  setTheme,
  settled,
  shot,
} from "./helpers";

for (const route of ROUTES) {
  for (const theme of ["light", "dark"] as const) {
    test(`${route.name} (${theme}): renders, no network, axe clean, no sideways scroll`, async ({
      page,
    }, info) => {
      const g = guard(page);
      await setTheme(page, theme);
      const res = await page.goto(route.path);
      expect(res?.status()).toBe(route.name === "not-found" ? 404 : 200);
      await settled(page);
      await expect(page.locator("h1")).toHaveCount(1);
      // The About me link is on every page: in the site nav and footer, or in the demo bar.
      const about = page.locator(`a[href="${ABOUT_ME_URL}"]`);
      expect(await about.count()).toBeGreaterThan(0);
      for (const a of await about.all()) {
        await expect(a).toHaveAttribute("target", "_blank");
        await expect(a).toHaveAttribute("rel", "noopener noreferrer");
      }
      await expectNoHorizontalScroll(page);
      await expectAccessible(page, info, `${route.name}-${theme}`);
      await shot(page, info, `${route.name}-${theme}`);
      await g.check();
    });
  }
}

test("the landing page has the About me link in the nav or menu, the footer and the closing band", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.locator(`header a[href="${ABOUT_ME_URL}"]`).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.locator(`footer a[href="${ABOUT_ME_URL}"]`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Built by Tiju Lukose" })).toBeVisible();
  await expect(
    page.locator(`section a[href="${ABOUT_ME_URL}"]`, { hasText: "About me" }).last(),
  ).toBeVisible();
});

test("sign-in and sign-up are closed", async ({ page }) => {
  for (const path of ["/login/", "/signup/"]) {
    await page.goto(path);
    await expect(
      page.getByText("Sign-ups and sign-ins are closed.", { exact: false }),
    ).toBeVisible();
    await expect(page.getByLabel("Email")).toBeDisabled();
    await expect(page.getByLabel("Password")).toBeDisabled();
    await expect(page.getByRole("button", { name: /Sign in|Create account/ })).toBeDisabled();
  }
});

test("/app opens the document list", async ({ page }) => {
  await page.goto("/app/");
  await page.waitForURL(/\/app\/documents\/$/);
  await expect(page.getByRole("heading", { name: "Documents", level: 1 })).toBeVisible();
});

test("no horizontal scroll at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  for (const route of ROUTES) {
    await page.goto(route.path);
    await settled(page);
    await expectNoHorizontalScroll(page);
  }
});
