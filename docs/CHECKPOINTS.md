# Checkpoints

The rework brief asks to stop for review at several points. This run had nobody to answer, so each
checkpoint records what would have been shown, the decision taken, and the assumptions made.
Screenshots live in `frontend/test-results/static/` after `pnpm e2e:static` (not committed).

## Phase 0: audit and plan

- Shown: `docs/STATIC_REWORK_PLAN.md`.
- Decisions taken without approval:
  - Static mode is a build-time switch (`NEXT_PUBLIC_DEMO=static`) on the same Next.js app, not a
    second app. `pnpm build` still produces the standalone full-stack image.
  - The data layer is one `Backend` interface; the implementation is picked by a Turbopack alias
    (`@/lib/api/impl`), so the static bundle contains no `openapi-fetch` client, no login form and
    no session code.
  - Fixtures come from running the real pipeline offline (`backend/scripts/export_static_fixtures.py`),
    not from hand-written JSON.
  - `/benchmarks` stays at the same URL but becomes a method page with the one real result (the OCR
    pilot) and its provenance. The full-stack mode still shows benchmark results once a run exists.
  - Uploading an arbitrary file is disabled in static mode (no model to read it). Samples run the
    recorded pipeline instead, which is also how the real demo mode works.
- Finding: sample 05 (photocopy) does not match the fake backend's image hash after rendering
  (Hamming distance 9, threshold 6), so the keyless demo returns an empty extraction for it. This is
  existing backend behaviour; the static demo shows it honestly as the "unrecognised document" case.

## Progress audit (resumed run)

Checked on the working tree before continuing. Commands run in `frontend/`: `pnpm install`
(lockfile up to date), `pnpm typecheck` (passes), `pnpm lint` (3 errors, 1 warning), `pnpm test`
(2 files, 19 tests pass). The fixture export was re-run offline
(`cd backend && uv run --offline python -m scripts.export_static_fixtures`) and its output was
byte-identical to the committed `frontend/fixtures/pipeline-runs.json` and every image under
`frontend/public/demo/`, so the fixtures still match what the real pipeline produces.

Finished:
- `docs/STATIC_REWORK_PLAN.md` and `docs/WALKTHROUGH.md`: complete and consistent with the code.
- `frontend/design-system/`: identical to `~/Desktop/PlayingAround/design-system/src/`.
- `docs/DESIGN.md`: identical to the design system's `DESIGN.md`.
- `backend/scripts/export_static_fixtures.py`, `frontend/fixtures/pipeline-runs.json` (12 runs),
  `frontend/public/demo/pages/*.webp` and `frontend/public/demo/thumbs/*.jpg`.
- Runtime dependencies for the design system added to `frontend/package.json`
  (`@fontsource-variable/geist`, `@fontsource-variable/geist-mono`, `clsx`, `tailwind-merge`).

Partial:
- Lint fails only inside the vendored design system: two `<a href="/">` links
  (`@next/next/no-html-link-for-pages`) and `setState` inside an effect in `useTheme`
  (`react-hooks/set-state-in-effect`). The design system is framework-neutral, so these are
  Next-specific lint rules, not bugs. Fixed by scoping the two rules off for `design-system/**`
  in `eslint.config.mjs` and logged in `docs/DESIGN_SYSTEM_REQUESTS.md`.

Missing (all built in this run, see the phase notes below):
- package scripts (`dev:static`, `build:static`, `preview:static`, `deploy:static`, `e2e:static`),
  the static export config and Turbopack alias;
- the `Backend` interface, the static implementation, scripted SSE replay, simulated mutations;
- closed `/login` and `/signup`, the 404 page, hosting files;
- the re-skin of every route, the walkthrough scenes, the landing page, the OG image;
- fixture schema tests, the no-runtime-network test, the static Playwright suite, the README update.

## Phase 1: design system and shell (resumed run)

- Global styles now import the vendored Foundry CSS (`app/globals.css`); `<html lang="en"
  data-accent="teal">`; Geist is self-hosted through `@fontsource-variable` (the old
  `next/font/google` build-time download is gone in both modes). `next-themes` was replaced by the
  design system's `useTheme` and `ThemeToggle`.
- Decision: the old shadcn token names (`text-muted-foreground`, `bg-card`, `bg-primary` and so on)
  were renamed to Foundry tokens across every component rather than aliased, so no second theme
  remains. The Radix-based overlays in `components/ui/` (dialog, alert dialog, dropdown menu, sheet,
  select, tooltip, command palette, tabs, checkbox) are kept for their behaviour and restyled with
  Foundry tokens, because Foundry has no overlays yet (logged in `docs/DESIGN_SYSTEM_REQUESTS.md`).
  Unused shadcn files, the old hero image and the now-unused `next-themes` and `cn` packages were
  removed (`pnpm remove --offline`).
- Public pages share `components/layout/site.tsx` (`SiteNav` with About me, a quiet "Sign in"
  link and the "Watch the demo" CTA; `SiteFooter` with About me). The app shell
  (`components/layout/app-shell.tsx`) follows Foundry's `AppShell` look (216 px sidebar, 48 px top
  bar) but uses real links; the static build shows a fixed "Demo reviewer" and a persistent
  "Demo workspace, simulated data" bar with About me.
- `/login` and `/signup` render `ClosedAuthCard` in the static build. In the live build `/login` is
  the real form, restyled, and `/signup` (new) explains that the owner creates accounts.
- `app/not-found.tsx` is the branded 404 (exported as `out/404.html`).
- Hosting files live in `frontend/static-hosting/` (`_headers`, `robots.txt`, `sitemap.xml`) and
  are copied into `out/` by `pnpm build:static`. Changed from the brief's `public/` because a
  `public/robots.txt` would clash with the live app's `app/robots.ts` metadata route.
- Static mode leaves out `proxy.ts`, `robots.ts` and `sitemap.ts` by setting
  `pageExtensions: ["tsx"]` (Next finds `proxy.ts` through `pageExtensions`; a static export
  cannot have one).
- Would have shown: before and after screenshots of documents, queue and review. Instead every
  route was converted and screenshotted at the end of Phase 3 (see below).

## Phase 2: static data layer

- `lib/api/backend.ts` is the one `Backend` interface (same request and response types as the
  generated OpenAPI client). `lib/api/live.ts` wraps `openapi-fetch`, SSE and the XHR upload;
  `lib/api/static.ts` serves `fixtures/pipeline-runs.json` through `lib/demo/fixtures.ts` with an
  in-memory store. `lib/api/impl.ts` re-exports the live one; `next.config.ts` aliases it to the
  static one when `NEXT_PUBLIC_DEMO=static`. Checked on the build output: no `/api/` paths,
  `EventSource`, session cookie name, password field or demo-login text in `out/`.
- Streams: `backend.subscribe()` replays a sample's recorded events 600 ms apart, then restores the
  recorded result. Mutations: review save and approve (re-validated in the browser with the
  existing validation mirror, `fields_changed` computed like the API), sample runs, dataset export
  (real SHA-256 of the manifest, marked Simulated), JSON and CSV export (built in the browser with
  the API's column order and approved-only rule). Uploading an arbitrary file is off, with an
  explanation; the redact tool works fully in the browser and offers a synthetic sample page.
- Decision: cost and latency are hidden in the static build (the offline backend's $0 and 0 ms are
  not meaningful numbers), and the cost column only appears in the live build.
- Tests: `tests/unit/fixtures.test.ts` (zod schema for the fixture, page and thumbnail files exist,
  walkthrough cases still present, the OCR pilot copy equals `evals/results/ocr_pilot.json`) and
  `tests/unit/static-backend.test.ts` (counts, filters, replay, review, export, dataset).
- No runtime network: every static Playwright test fails on any request to another origin or to
  `/api/`.

## Phase 3: every route re-skinned

- Converted: landing, `/app/documents`, `/app/queue`, `/app/upload`, `/app/review/[id]` (page
  viewer, field confidence and edit notes, validator flags with jump-to-field, compare drawer,
  shortcuts), `/app/redact`, `/app/models`, `/benchmarks`, `/login`, `/signup`, 404, error pages.
- States designed on every data screen: loading skeletons, empty states (`EmptyState`), errors
  with retry (`components/common/states.tsx`), disabled controls with a reason (uploads off, no
  models registered, compare with one backend). Every synthetic invoice carries a Synthetic badge.
- Phone layouts: documents become cards, the review screen uses Invoice / Fields / Checks tabs
  with a fixed action bar, the app nav is a sheet. Tables that can scroll sideways do so inside
  their own container; no page scrolls sideways from 320 px up (tested).
- Would have shown: screenshots of every route, light and dark, desktop and phone. They are in
  `frontend/test-results/static-screenshots/<device>/<route>-<theme>.png` after
  `pnpm e2e:static`, and were looked at for this checkpoint.

## Phases 4 and 5: storyboard and walkthrough

- `docs/WALKTHROUGH.md` was already written; it was followed, with the small layout changes listed
  at its end.
- Scenes are pure functions of `t` built from the fixture data and the real status, badge, check
  and stage components (`components/walkthrough/scenes.tsx`). Each has a separate compact layout
  for phones (`AppShell compact` plus a bottom tab bar). The walkthrough and its data load after the
  hero (`components/walkthrough/lazy.tsx`) with the box reserved, so CLS stays at 0.
- Reduced motion is the design system's behaviour (no autoplay, final state, previous and next);
  a Playwright test checks it.
- Frame screenshots: `test-results/static-screenshots/{desktop-1440,iphone-13}/walkthrough-<scene>-<30|65|97>-<theme>.png`,
  taken with Playwright's fake clock so each frame is at an exact time.

## Phase 6: landing page

- Hero (headline, lede, "Watch the walkthrough", "Explore the app"), walkthrough, stack marquee
  (technologies the full system uses), How it works (4 steps), What it does (6 features), Under the
  hood (inline SVG architecture diagram with a separate phone layout, and 4 design decisions), FAQ
  (6 honest answers), closing band "Built by Tiju Lukose" with About me, footer.
- No statistics strip: there are no measured product numbers to show.
- OG image: `frontend/public/og.png` (1200 x 630) from `pnpm og:image` (`scripts/og-image.mjs`).

## Phase 7: tests, accessibility, performance

- `tests/static/` (Playwright, `playwright.static.config.ts`) on iPhone 13, Pixel 7, iPad and a
  1440 px desktop: every route in light and dark (status code, one `h1`, About me links with
  `target="_blank"` and `rel="noopener noreferrer"`, axe with zero serious or critical
  violations, no sideways scroll, screenshot), closed sign-in, the 404, a 320 px pass, the
  walkthrough (autoplay and all seven steps), reduced motion, a sample replay, a correction and
  approval, filtering, search and export. Every test fails on a request to another origin or to
  `/api/`, on a console error, and on a Content-Security-Policy violation (the preview server
  sends the production CSP).
- Bugs found by these tests and fixed:
  - React hydration error #418 on slow devices: the inline theme script in `<head>` was a
    hydratable node that the chunk loader's `<script>` tags displaced. Moved to the start of
    `<body>`. Also loaded sonner and the zoomable page viewer after hydration, because both insert
    a `<style>` into `<head>` when their module runs.
  - Zod's JIT probe (`new Function`) was a CSP violation; zod now runs with `jitless: true`.
  - Status pill text was just under AA contrast in light mode (4.49:1); darker success and
    warning tokens locally.
  - Page-level sideways scroll on iPad from `sr-only` spans inside a non-positioned table scroller.
- Lighthouse (mobile, simulated throttling, 3 runs each, `lighthouserc.static.json`, served
  gzip-compressed by `pnpm preview:static` as Cloudflare Pages would): see the final numbers in
  "Verification" below.
- Landing JavaScript: about 189 kB gzipped before the walkthrough (module scripts only; a 39 kB
  `noModule` polyfill is not loaded by modern browsers). The walkthrough and its fixtures add about
  52 kB gzipped after the hero has rendered.
- README: "Live demo (simulated data)" section, how the static build works, deploy guide (not run).

## Verification (end of resumed run)

All run on this machine; none needed a network service, key or paid API.

- `frontend`: `pnpm typecheck` passes; `pnpm lint` 0 errors, 1 warning (the existing
  `react-hooks/incompatible-library` note on `useVirtualizer`); `pnpm exec prettier --check .`
  passes; `pnpm test` 4 files, 31 tests pass.
- `pnpm build:static` produces `out/` (26 pages, `404.html`, `_headers`, `robots.txt`,
  `sitemap.xml`). `pnpm e2e:static`: 152 passed, 4 skipped (walkthrough frames are only taken on
  the desktop and iPhone projects), 0 failed.
- Lighthouse (mobile, simulated throttling, 3 runs, `lighthouserc.static.json`, all assertions
  pass): `/` performance 95, accessibility 100, best practices 100, SEO 100, LCP about 2.9 s,
  CLS 0; `/app/documents/` 93, 100, 100, 100, LCP about 3.2 s, CLS 0. Measured against the local
  preview server with gzip, not against Cloudflare.
- Live mode: `pnpm build` still produces the standalone server (`.next/standalone/server.js`)
  with the proxy, `robots.txt` and `sitemap.xml` routes.
- Backend: `uv run ruff check .`, `ruff format --check .` and `mypy .` pass; `pytest -q`:
  85 passed, 17 errors. The 17 are the API and auth tests that start Postgres, Redis and S3 with
  testcontainers; Docker is not running on this machine, so they could not run. Backend code was
  not changed. `synth`: 41 tests pass, mypy passes, ruff reports one E501 line in `generate.py`
  that predates this work. `evals`: ruff, mypy and 7 tests pass.
- Not run here: the Docker images, `docker compose up`, the live full-stack Playwright suite
  (`pnpm e2e`, needs the stack) and live Lighthouse. Note: running `uv run` without `--frozen` in
  `synth/` rewrote its stale `uv.lock`; the file was restored from `HEAD` with `git show`.

## Needs user

- **Commits.** None were made. Everything is in the working tree.
- **Next.js security notice.** Resolved: `next` and `eslint-config-next` upgraded 16.4.2 to
  16.4.6 (advisories GHSA-mfr8-8qww-v76h and GHSA-vc7v-qv4w-wrv8 and others, patched in 16.4.5).
  After the upgrade: typecheck, lint, 31 unit tests, `pnpm build:static`, `pnpm build` and
  `pnpm e2e:static` (152 passed, 4 skipped) all pass, with no security notice. `pnpm audit --prod`
  still lists 14 advisories in transitive packages (hono, @hono/node-server, body-parser,
  fast-uri, systeminformation, minimatch), none in `next`. Not addressed.
- **Deploy.** `pnpm deploy:static` (`wrangler pages deploy out --project-name invoicelens`) needs
  a Cloudflare login. Not run.
- **Domain.** `https://invoicelens.pages.dev` is assumed in `lib/site.ts` (`SITE_URL`),
  `static-hosting/robots.txt` and `static-hosting/sitemap.xml`. Change all three if the project
  name differs.
- **Source link in the FAQ.** The FAQ does not link to the repository because I do not know if
  or where it is public. Add a link if you want one.
- **Old screenshots.** `docs/screenshots/*.png` and `docs/demo.gif` show the pre-redesign UI and
  need the running stack to regenerate. New static ones are in `docs/screenshots/static/`.
- **Design system.** Ten requests for the Foundry design system are in
  `docs/DESIGN_SYSTEM_REQUESTS.md` (lint scope, theme store, touch targets, overlays, `dark:`
  variant, status contrast, sign-in slot, theme script placement, hero LCP). The vendored copy in
  `frontend/design-system/` was not edited.
