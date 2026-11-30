# InvoiceLens

[![Live demo: invoicelens.pages.dev](https://img.shields.io/badge/live_demo-invoicelens.pages.dev-2563eb?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://invoicelens.pages.dev)

InvoiceLens reads Indian GST invoices (PDF, scan or phone photo) and returns JSON that an
accounting system can use. Every value is checked against GST rules before anyone relies on it.
When a check fails, a person reviews the invoice, with the failing fields highlighted next to the
page.

![Review screen: the invoice page beside its fields, with failed GST checks listed](docs/screenshots/static/review-desktop-light.png)

<sub>Screenshots show the static demo build, with synthetic invoices.</sub>

**[Live demo](https://invoicelens.pages.dev) (simulated data):** a static build of the frontend on Cloudflare Pages.

The repo also measures whether a small fine-tuned open model (Qwen3.5-2B with LoRA, served by
vLLM) can match frontier APIs on this task, and at what cost per document.
[EVALS.md](EVALS.md) holds the results; the [method](evals/README.md) explains how they are
measured.

> **Benchmark status:** the pipeline, data and scripts are complete. The paid benchmark and
> training runs have not run yet, so no accuracy or cost numbers are published. Every number this
> repo reports will come from a recorded run.

## Live demo (simulated data)

The public site is a **static build** of this frontend: the landing page with an animated
walkthrough, and a read-only Explore workspace under `/app`. It has no backend, makes no network
requests besides its own static files, and costs nothing to host. Every invoice in it is
synthetic and marked with a Synthetic badge.

- **Where the data comes from.** `backend/scripts/export_static_fixtures.py` runs the real
  pipeline (`run_pipeline`: render, extract, QR, validate, repair once, score, route) offline over
  the 12 bundled samples with the free deterministic backend, and writes
  `frontend/fixtures/pipeline-runs.json` plus the rendered pages. The demo replays those recorded
  runs, so it shows what the product really does with those samples, including the photocopy it
  does not recognise.
- **What is simulated.** Timings between pipeline stages, timestamps, and every change you make:
  saved reviews, approvals and dataset exports live in memory and reset on reload. Uploading your
  own file is turned off (there is no model behind the static site); the samples run instead.
- **What is closed.** `/login` and `/signup` show a closed sign-in card. There is no session or
  login code in the static bundle.
- **Numbers.** The only measured result on the site is the OCR engine pilot on `/benchmarks`
  (50 synthetic invoices, one run on a laptop CPU, from `evals/results/ocr_pilot.json`). No
  accuracy, cost or latency figures are shown, because those runs have not happened.

How the static build works:

```bash
cd frontend
pnpm dev:static        # http://localhost:3160 with NEXT_PUBLIC_DEMO=static
pnpm build:static      # static export to out/, plus _headers, robots.txt and sitemap.xml
pnpm preview:static    # serve out/ on http://127.0.0.1:3161 the way Cloudflare Pages does
pnpm e2e:static        # Playwright on iPhone 13, Pixel 7, iPad and 1440 px desktop
pnpm og:image          # regenerate public/og.png
```

`NEXT_PUBLIC_DEMO=static` switches three things at build time in `next.config.ts`: static export
(`output: "export"`, trailing slashes, unoptimised images), a Turbopack alias that swaps the API
client (`lib/api/live.ts`) for the fixture-backed one (`lib/api/static.ts`) behind the same
`Backend` interface, and the sign-in panel for the closed card. Without the variable, `pnpm build`
still produces the standalone full-stack image used by Docker Compose.

### Deploy the static demo (Cloudflare Pages)

Deployed at [invoicelens.pages.dev](https://invoicelens.pages.dev). The Pages project is connected
to this repository, so every push to `main` builds and deploys. Settings: root directory
`frontend`, build command `pnpm build:static`, output directory `out`, variables
`NODE_VERSION=24`, `PNPM_VERSION=12.14.0` and `SITE_URL=https://invoicelens.pages.dev`.

`out/_headers` sets the security headers (CSP, `nosniff`, `X-Frame-Options: DENY`, referrer and
permissions policies) and long caching for `/_next/static/*`. If the project name or domain
changes, update `SITE_URL` (used for canonical and Open Graph URLs), `static-hosting/robots.txt`
and `static-hosting/sitemap.xml`.

## What it does

- **Extracts into a typed GST schema:** parties with GSTINs and state codes, place of supply,
  line items (HSN/SAC, quantity, rate, taxable value, CGST/SGST/IGST/cess), totals, amount in
  words and IRN.
- **Validates without a model:**
  - GSTIN checksum and state code
  - intra- vs inter-state tax logic
  - arithmetic within ₹1
  - HSN format, dates and IRN format
  - the e-invoice QR code, when there is one: its payload is compared with the extracted GSTINs,
    invoice number, date and total (the QR's signature is not verified yet)
- **Repairs once.** Failed checks go back to the model. The answer is kept only if it has fewer
  errors.
- **Routes by confidence.** Clean, high-confidence invoices are approved automatically. The rest
  wait in a review queue, least confident first.
- **Swaps backends behind one interface:**
  - Claude Sonnet 5.5 or Azure OpenAI
  - RapidOCR + Claude Haiku 5.5
  - the fine-tuned open model on a GPU that scales to zero
  - a free deterministic backend for the demo and tests
- **Closes the loop.** Approved corrections become training data, which the next fine-tune uses.

## Quickstart

Requires Docker. No API key is needed: the default backend is the free deterministic one.

```bash
cp .env.example .env    # optional; set SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD for an owner account
make up                 # http://localhost
make seed               # create the owner account from .env
```

To try it without signing in, use **Try the demo** on the sign-in page and process one of the
bundled sample invoices. Each demo visitor gets a private sandbox. It is deleted after an hour and
is never used for training.

To use a real model, set `DEFAULT_BACKEND` and that backend's keys in `.env` (see
`.env.example`), then run `make up` again. MLflow (`:5000`) and Jaeger (`:16686`) listen on
localhost only. If a port is taken, change `HTTP_PORT`, `MLFLOW_PORT` or `JAEGER_PORT`.

## Screenshots

From the static build (`pnpm e2e:static` saves every route on four devices, light and dark, to
`frontend/test-results/static-screenshots/`):

| Review (desktop) | Review (phone, dark) | Walkthrough: correct and approve |
| --- | --- | --- |
| ![Review screen on desktop](docs/screenshots/static/review-desktop-light.png) | ![Review screen on a phone, dark theme](docs/screenshots/static/review-phone-dark.png) | ![Walkthrough scene: a corrected field passes every check and is approved](docs/screenshots/static/walkthrough-correct-approve.png) |

The older files directly in `docs/screenshots/` and `docs/demo.gif` show the interface before the
redesign and were made against the running stack.

## How it fits together

```mermaid
flowchart LR
  B([Browser]) --> C[Caddy] --> W[Next.js] & A[FastAPI]
  A --> P[(Postgres)] & S[(S3)] & R[(Redis)]
  R --> K[arq worker] --> M{{Claude / Azure / OCR+Haiku / vLLM}}
  K --> V[validators + QR] --> Q[confidence routing]
```

[ARCHITECTURE.md](ARCHITECTURE.md) covers the pipeline, backends, data model and flywheel.
[SECURITY.md](SECURITY.md) covers where invoice data goes, retention, prompt injection and
accounts.
[docs/DEVELOPER_NOTES.md](docs/DEVELOPER_NOTES.md) is the developer walkthrough: where each part
lives, how each feature works, and what must stay in sync.

## From v1 to v2

[v1](https://github.com/tiju07/Invoice-Extraction-Bot) (kept in its original repository)
was a Streamlit app. It extracted the text layer from PDFs, asked Azure OpenAI for a handful of
fields, and turned the reply into a Python object with `eval()`. Scans and photos failed. A
misread GSTIN looked exactly like a correct one, and model output was executed as code.

v2 keeps the idea and replaces everything around it:

| | v1 | v2 |
| --- | --- | --- |
| Input | Digital PDFs only | PDFs, scans and photos, rendered at 300 dpi, deskewed |
| Output | Free-form text, `eval()` | Schema-locked JSON (structured outputs and guided decoding) |
| Correctness | Trust the model | Deterministic GST validators, QR cross-check, one repair, human review |
| Models | One API | Four interchangeable backends, including a fine-tuned open model |
| Evidence | None | A benchmark on seen, unseen and real invoices |
| App | Streamlit | FastAPI, Postgres, workers, Next.js review UI, CI, deploy pipeline |

## Design decisions

- **Validators before confidence.** Model probabilities are not calibrated, but GST arithmetic is
  exact. An invoice is auto-approved only when every check passes and no field is in doubt.
- **The e-invoice QR is strong evidence.** Its payload comes from the government portal, so a
  value that contradicts it is flagged, and a value that matches it gets high confidence. The
  signature is not verified yet, so a forged QR is not detected (see Limitations).
- **One prompt, one schema for every backend.** The benchmark then compares models, not prompt
  engineering.
- **Synthetic training data with a held-out-layout test.** No public labelled GST dataset exists,
  and real invoices carry personal data. To catch layout memorisation, 5 of the 25 templates are
  kept out of training entirely.
- **Real invoices only as a test set.** CI enforces this with a hash check.
- **Scale-to-zero GPU serving.** An idle demo costs nothing. The price is a cold start, which is
  measured and reported.
- **Spend needs consent.** Every paid script prints its estimate from official prices or measured
  throughput, and asks before it runs.

## Repository

| Path | What |
| --- | --- |
| `backend/` | FastAPI API, worker, validators, backends, migrations (`uv`) |
| `frontend/` | Next.js UI (`pnpm`), also built as the static demo (`pnpm build:static`) |
| `synth/` | Synthetic invoice generator ([dataset card](synth/DATASET.md)) |
| `evals/` | Benchmark runner and report ([method](evals/README.md)) |
| `training/` | Fine-tuning on Modal or any GPU box ([guide](training/README.md)) |
| `serving/` | vLLM endpoint and serving benchmark |
| `infra/` | Caddy, OpenTelemetry, [deploy guide](infra/DEPLOY.md) |
| `docs/` | Screenshots, write-up draft |

## Development

```bash
make help          # every target, with what it costs
make test          # lint, types and tests for backend, synth, evals and frontend
make e2e           # Playwright on iPhone 13, Pixel 7, iPad and desktop, with axe; Lighthouse CI
make synth         # regenerate the 2,700 synthetic invoices into data/ (not committed)
make eval-smoke    # scoring smoke test on recorded responses, offline
make types         # regenerate the typed API client after backend changes
```

CI runs all of the above, as well as:

- the migration drift check
- the OpenAPI client drift check
- the real-invoice leakage check
- Trivy scans of both images

The Lighthouse figures for the static build are in `docs/CHECKPOINTS.md` with how they were
measured. The earlier full-stack figures predate the redesign and are not repeated here.

Local S3 runs on [SeaweedFS](https://github.com/seaweedfs/seaweedfs), because MinIO stopped
publishing community Docker images in October 2025. The app uses only the S3 API.

## Limitations

- The synthetic data has no credit notes, export invoices, reverse-charge invoices or handwritten
  bills, and real-invoice coverage depends on the test set you add.
- GST rates in the generator approximate the schedule; this is not tax advice.
- The e-invoice QR's signature is not verified, so a forged QR whose payload matches doctored
  printed values would raise those fields' confidence. Verifying it against NIC's public key is
  the fix.
- PII redaction finds phone numbers, e-mail addresses, Aadhaar numbers, account numbers and
  personal PANs, but not names or addresses. Check every page by eye.
- The deterministic demo backend knows only the bundled samples. Any other upload gets an empty
  extraction, ready to fill in by hand, unless a real backend is configured.
