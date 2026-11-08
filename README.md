# InvoiceLens

InvoiceLens reads Indian GST invoices (PDF, scan or phone photo) and returns JSON that an
accounting system can use. Every value is checked against GST rules before anyone relies on it.
When a check fails, a person reviews the invoice, with the failing fields highlighted next to the
page.

![A sample invoice is processed, a flagged tax total is corrected, and the invoice is approved](docs/demo.gif)

The repo also measures whether a small fine-tuned open model (Qwen3.5-2B with LoRA, served by
vLLM) can match frontier APIs on this task, and at what cost per document.
[EVALS.md](EVALS.md) holds the results; the [method](evals/README.md) explains how they are
measured.

> **Benchmark status:** the pipeline, data and scripts are complete. The paid benchmark and
> training runs have not run yet, so no accuracy or cost numbers are published. Every number this
> repo reports will come from a recorded run.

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

| Review (desktop) | Review (phone) | Upload |
| --- | --- | --- |
| ![Review screen on desktop](docs/screenshots/review-desktop-light.png) | ![Review screen on a phone](docs/screenshots/review-phone-light.png) | ![Upload page with sample invoices](docs/screenshots/upload-light.png) |

Every screen also has a dark theme (`docs/screenshots/*-dark.png`). Regenerate the screenshots
with `SCREENSHOTS=1 pnpm exec playwright test screenshots --project=desktop-1440` against a
running stack. The GIF is `test-results/hero/*.webm` converted with ffmpeg.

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

[v1](https://github.com/tiju07/Invoice-Extraction-Bot/tree/v1.0.0) (tag `v1.0.0`, branch `v1`)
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
| `frontend/` | Next.js UI (`pnpm`) |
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

The last local Lighthouse run (mobile) on `/` and `/benchmarks` scored performance 93 and 94,
with 100 on accessibility, best practices and SEO.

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
