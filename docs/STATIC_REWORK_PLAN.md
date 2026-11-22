# Static rework plan (InvoiceLens)

Goal: a static, zero-cost build of the InvoiceLens frontend for Cloudflare Pages, in the Foundry
design system (accent `teal`), with an animated walkthrough on the landing page. The full-stack
mode (FastAPI, Postgres, workers, Caddy, Docker) stays exactly as it is and remains the default
for `pnpm build`.

Everything below was read from the code on the day of the audit: `frontend/app`, `frontend/components`,
`frontend/lib`, `frontend/tests`, `backend/app` (API, pipeline, fake backend, samples),
`evals/` and the committed results.

## 1. Route inventory

| Route | What it shows | API calls | Static export |
|---|---|---|---|
| `/` | Landing page (hero image with ticks, steps, checks, stack) | `POST /api/auth/demo` from "Try the demo" | Yes. Replaced by the new landing page with the walkthrough. |
| `/benchmarks` | Benchmark results, or "No published runs yet", plus method, metrics, limitations | none (reads `lib/generated/benchmarks.json`, which is empty) | Yes. Rebuilt as a method page: results not published, plus the one real committed result (OCR pilot) with its provenance. |
| `/login` | Sign-in form and "Try the demo" | `POST /api/auth/login`, `POST /api/auth/demo` | Static mode: `ClosedAuthCard`. Full mode: the real form, re-skinned. |
| `/signup` | (does not exist) | none | New in both modes. Static: `ClosedAuthCard mode="signup"`. Full: explains accounts are created by the owner (`make seed`). |
| `/app` | Redirects to `/app/upload` | none | `redirect()` is exported as a client redirect page. |
| `/app/upload` | Dropzone with upload progress and live stages; sample picker | `GET /api/limits`, `POST /api/documents` (XHR), `GET /api/samples`, `POST /api/samples/{id}/use`, SSE `/api/documents/{id}/events`, thumbnails | Yes. Uploads are disabled in static mode (there is no model to read an arbitrary file); samples run a scripted pipeline. |
| `/app/documents` | Virtualised table (phone: cards), search, status filter, export menu | `GET /api/documents` (cursor pages), `GET /api/exports?format=` | Yes. Export downloads a JSON or CSV file built in the browser. |
| `/app/queue` | Counts and the review queue, least confident first | `GET /api/review/queue` | Yes. |
| `/app/review/[id]` | Page viewer, editable form, live GST checks, compare drawer, shortcuts | `GET /api/documents/{id}`, `GET /api/review/queue`, `POST /api/reviews`, `GET .../extractions`, `POST .../extract`, page images | Dynamic segment: `generateStaticParams` returns the fixture document ids in static mode. |
| `/app/redact` | Client-side redaction canvas, download PNG, upload redacted | `POST /api/documents` (upload redacted) | Yes. Redaction and download work fully in the browser; "Upload redacted" is removed in static mode. |
| `/app/models` | Training data exports and model versions | `GET /api/datasets`, `POST /api/datasets/export`, `GET /api/models`, `POST /api/models/{id}/activate` | Yes. No models are registered (training has not run), so the empty state is the true state. Dataset export is simulated. |
| `not-found`, `error`, `global-error` | Error pages | none | Yes (`404.html` is generated). |
| `robots.ts`, `sitemap.ts` | Metadata routes | none | Excluded in static mode; static `robots.txt` and `sitemap.xml` are copied into `out/`. |
| `proxy.ts` | Redirects `/app/*` to `/login` without the session cookie | n/a | Not allowed in a static export. Excluded in static mode (see section 3). |

Server-only features found: `proxy.ts`, `rewrites` and `headers` in `next.config.ts`,
`output: "standalone"`, `next/font/google` (fetches fonts at build time), `next/image` with the default
loader (hero image). No route handlers, server actions, `cookies()` or `next/headers`.

## 2. API inventory

Types come from `lib/api/schema.d.ts` (generated from FastAPI's OpenAPI) through `lib/api/types.ts`.

| Endpoint | Request | Response |
|---|---|---|
| `GET /api/auth/me` | none | `Me` (401 when signed out) |
| `POST /api/auth/login` | `LoginIn` | 204 |
| `POST /api/auth/demo` | none | 204 |
| `POST /api/auth/logout` | none | 204 |
| `GET /api/limits` | none | `Limits` |
| `GET /api/documents` | `status?`, `q?`, `cursor?`, `limit` | `DocumentList` |
| `GET /api/documents/{id}` | path id | `DocumentDetail` |
| `GET /api/documents/{id}/extractions` | path id | `ExtractionOut[]` |
| `POST /api/documents/{id}/extract` | `ExtractIn` | `DocumentSummary` |
| `GET /api/documents/{id}/pages/{n}/image` | path | JPEG |
| `POST /api/documents` | multipart file | `UploadResult` |
| `GET /api/review/queue` | none | `Queue` |
| `POST /api/reviews` | `ReviewIn` | `ReviewOut` |
| `GET /api/samples` | none | `Sample[]` |
| `GET /api/samples/{id}/thumbnail` | path | JPEG |
| `POST /api/samples/{id}/use` | path | `UploadResult` |
| `GET /api/exports?format=csv|json` | query | file download |
| `GET /api/datasets` / `POST /api/datasets/export` | none | `DatasetOut[]` / `DatasetOut` |
| `GET /api/models` / `POST /api/models/{id}/activate` | path | `ModelOut[]` / `ModelOut` |

The static data layer implements one `Backend` interface (`lib/api/backend.ts`) with the same
request and response types. The real implementation wraps `openapi-fetch`; the demo
implementation reads fixtures and keeps an in-memory store. The implementation is chosen at build
time with a Turbopack alias, so the static bundle does not contain the real client or any auth code.

## 3. Streams and mutations

| Call | Real behaviour | Static simulation |
|---|---|---|
| SSE `/api/documents/{id}/events` (`lib/sse.ts`) | `stage`, `extracted`, `validated`, `repaired`, `routed`, `error`; polling fallback | The exact event list recorded from the real pipeline for that sample, replayed on a fixed schedule (about 450 ms apart). |
| `POST /api/samples/{id}/use` | Creates a document and queues the worker | Resets that sample's document to "processing" in memory and replays its events. |
| `POST /api/documents` (upload) | Uploads a file | Disabled with an explanation. The redaction tool's "Upload redacted" is removed. |
| `POST /api/reviews` | Saves corrections, re-validates on the server, approves | Saved in memory; the browser re-validates with the existing validation mirror (`lib/validation-mirror.ts`, kept in parity with the backend by a test). Shows "Simulated, resets on reload". |
| `POST /api/documents/{id}/extract` | Runs another backend | Not offered: the demo has one backend (the offline one). The compare drawer shows the single run and says why. |
| `POST /api/datasets/export` | Writes a dataset version | In-memory row marked "Simulated". |
| `POST /api/models/{id}/activate` | Activates a model | Not reachable: no models are registered, which is the true state. |
| `GET /api/exports` | File download | Built in the browser from the in-memory store (CSV or JSON). |
| Login, demo session, logout | Cookies | Removed. `/login` and `/signup` are closed; the shell shows a fixed demo user and no sign-out. |

Nothing persists. A reload resets the store. Every simulated action ends in a designed state; none
can fail because the backend is missing.

## 4. Fixture plan

| Fixture | Source | Provenance |
|---|---|---|
| `fixtures/pipeline-runs.json` | `backend/scripts/export_static_fixtures.py` runs the real `run_pipeline` (render, extract, QR, validate, repair once, score, route) over the 12 bundled samples with the keyless fake backend, offline | Real pipeline output on synthetic invoices. Backend shown as "Offline demo". |
| `public/demo/pages/*.webp`, `public/demo/thumbs/*.jpg` | Same script: rendered pages (downscaled to 1400 px) and the committed thumbnails | Synthetic invoices from `synth/` |
| Document list, queue, counts | Derived from the runs plus one failed upload (an unreadable file, the message the worker really sends) | The failed row is labelled synthetic |
| Validation | `lib/validation-mirror.ts` and `lib/generated/state-codes.json` (already generated from the backend) | Real rules |
| OCR pilot | `evals/results/ocr_pilot.json`, produced by `evals/ocr_pilot.py` on 50 synthetic validation documents on a local CPU (see `evals/README.md`) | Shown on `/benchmarks` with that provenance |

Labelled "Simulated": timings between pipeline stages, timestamps, saved reviews, dataset exports,
and cost (the offline backend costs nothing, so the real value is $0.00 and is shown as such).
No benchmark accuracy, cost per 1,000 invoices, or latency numbers are shown anywhere: the README says
those runs have not happened.

Finding during the audit: sample 05 (photocopy) does not match the fake backend's image hash after
rendering (distance 9, threshold 6), so the real pipeline returns an empty extraction for it and
routes it to review. The fixtures keep this behaviour (it is what the product does) and the demo
uses it as the "unknown document" edge case. Fixing the hash is a backend change and out of scope.

## 5. Design audit (current UI against `docs/DESIGN.md`)

- Colours: custom indigo "ink" accent (`#3340a0`) and a grey page canvas; five categorical chart colours. Foundry wants white or near-black canvas and one product accent (teal).
- Theme: `next-themes` with a `.dark` class; Foundry uses `data-theme` plus `themeInitScript`.
- Fonts: `next/font/google` (network at build time). Foundry self-hosts Geist through `@fontsource-variable`.
- Components: default shadcn ("radix-nova") look throughout: `rounded-lg` cards on grey, `shadow-lg` floating JSON card on the hero, `border-2 border-dashed` dropzone, filled indigo avatar circle.
- Typography: `font-semibold`/`font-bold` headings everywhere; Foundry uses weight 500 with negative tracking and mono labels.
- Tables: header cells in sentence-case muted text instead of mono labels; some numeric columns not right-aligned.
- Landing: no walkthrough, no About me link, no FAQ, a static hero image, a "Measured, not claimed" block that would show results if any existed.
- Inconsistent components: three different status renderings (badge, plain text, coloured spans), two empty-state styles.
- States: most screens have loading and error states, but error states are bare text plus a button; the queue empty state and the models empty state differ.
- Mobile: header theme toggle hidden below 640 px; review screen has a separate tablet layout; the documents table is hidden on phones (cards instead), which is good and stays.
- Emoji: none found. Copy is mostly calm; a few lines are marketing-like ("Models misread. The rules don't.").

## 6. Storyboard outline

Seven scenes, about 52 seconds, built on the real screen components:

1. Queue overview: the workspace with processed invoices, two waiting for review.
2. Process a sample: a phone photo or scan is picked and the live stages stream in.
3. Validators catch a misread: the e-invoice sample's grand total disagrees with the QR and the arithmetic; the repair pass fixes it and it is approved automatically.
4. A mismatch needs a person: the intra-state invoice whose SGST does not equal CGST goes to review.
5. Review and correct: the reviewer jumps to the flagged field, fixes the value, and every check turns green.
6. Edge case: an unrecognised photocopy comes back with no line items; it is routed to review instead of being approved.
7. Export: the approved invoices are exported as schema-locked JSON.

The full per-second storyboard is in `docs/WALKTHROUGH.md`.
