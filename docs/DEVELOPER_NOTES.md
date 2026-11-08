# InvoiceLens developer notes

These notes are for a developer who needs to understand, change or explain this codebase. They
cover where each part lives, how each feature works end to end, and which pieces must stay in
sync. Code is referenced as `path` + function name, because line numbers drift.

Companion docs:

- [ARCHITECTURE.md](../ARCHITECTURE.md): diagrams
- [SECURITY.md](../SECURITY.md): data handling
- [evals/README.md](../evals/README.md): benchmark method
- [training/README.md](../training/README.md): fine-tuning
- [infra/DEPLOY.md](../infra/DEPLOY.md): production

---

## 1. The idea in one paragraph

A user uploads an Indian GST invoice.

1. A background worker renders it to page images.
2. A model (one of several interchangeable "backends") returns JSON in a fixed schema.
3. Deterministic Python validators check that JSON against GST rules: GSTIN checksum, tax logic,
   arithmetic, and the e-invoice QR payload.
4. If checks fail, the model gets **one** repair attempt.
5. Each field gets a confidence score. A clean, confident invoice is auto-approved; anything else
   goes to a review queue.
6. In the review UI, a person fixes fields next to the page image, with the same validators
   running live in the browser.

Approved corrections become training data for a small open model, which can be fine-tuned and
served as just another backend. A benchmark harness measures every backend on the same test sets,
using the same pipeline code the app uses.

---

## 2. Repository map

| Directory | Language / tooling | What lives there |
| --- | --- | --- |
| `backend/` | Python 3.14, `uv`, FastAPI, SQLAlchemy 2 (async), Alembic, arq | API, worker, pipeline, validators, backends, DB models, scripts |
| `frontend/` | Next.js 16 App Router, TypeScript, Tailwind 4, shadcn/ui, TanStack Query, `pnpm` | Landing page, benchmarks page, the `/app/*` product UI |
| `synth/` | Python, `uv`, Jinja2, Playwright Chromium, pypdfium2 | Synthetic invoice generator (25 HTML templates + augmentations) |
| `evals/` | Python, `uv` (depends on `backend` as an editable package) | Benchmark runner, metrics, report, real-test-set tools, leakage check |
| `training/` | Python 3.12, `uv`, TRL / PEFT / transformers, Modal | Dataset builder, fine-tuning, merge + FP8, Modal runner, promote |
| `serving/` | Python + Dockerfile | vLLM server on Modal, self-host Dockerfile, serving benchmark |
| `infra/` | Caddy, OTel collector config | Reverse proxy, telemetry pipeline, deploy guide |
| `.github/workflows/` | GitHub Actions | `ci.yml` (every push), `deploy.yml` (on `v*` tags) |
| `docs/` | | Screenshots, demo GIF, blog draft, these notes |
| `data/` (git-ignored) | | Generated synthetic data, training sets, real invoices, model outputs |

**Why separate `uv` projects?** `backend` must stay slim for its Docker image. `synth` needs a
browser. `evals` needs scipy and rapidfuzz. `training` needs a GPU stack on Python 3.12. `evals`
and `synth` install `backend` as an editable dependency, so they import the real schema,
validators and pipeline instead of copying them. `training` cannot (wrong Python version), so
`train.py` adds `evals/` and `backend/` to `sys.path` for the few pure modules it needs.

### Backend layout (`backend/app/`)

```
main.py            create_app(): routers under /api, Prometheus at /api/metrics, OTel, lifespan
config.py          Settings (pydantic-settings): every env var, with defaults
deps.py            FastAPI dependencies: DB session, Redis, current_user, require_role
models/__init__.py all ORM tables and enums
schemas/
  gst_invoice.py   GSTInvoice / Party / LineItem / FieldMeta: the canonical, strict schema
  draft.py         DraftInvoice (every leaf nullable) + Extraction: what models return
  invoice_math.py  consistent line/total arithmetic (used by synth and tests)
  api.py           request/response models for the HTTP API
api/               HTTP routes (documents, review, exports, samples, admin, meta, health)
auth/              login, demo personas, password hashing, sessions
pipeline/          render, classify_page, extract (core), validate, confidence, route, process (worker job)
validators/        gstin, state_codes, tax_logic, arithmetic, hsn, dates, einvoice_qr, checks
backends/          base interface, prompt, anthropic_vlm, ocr_llm, openai_compat, azure_openai_vlm, vllm_vlm, fake
workers/settings.py arq WorkerSettings: process_document job + purge_demo cron
events.py          stage events (Redis pub/sub + replay list) for SSE
storage.py         S3 client (aioboto3)
limits.py          rate limits and the daily spend cap (Redis counters)
pricing.py         official model prices with source URL + date
telemetry.py       structlog JSON logs, OTel tracing, Prometheus histogram
samples/           12 bundled demo invoices + samples.json (built by scripts/build_samples.py)
```

### Frontend layout (`frontend/`)

```
app/(marketing)/page.tsx   landing page (static)
app/benchmarks/page.tsx    benchmark page, built from lib/generated/benchmarks.json (static)
app/login/                 sign-in + "Try the demo"
app/app/layout.tsx         product shell (nav, banners, command menu)
app/app/{upload,documents,review/[id],queue,models,redact}/page.tsx
proxy.ts                   redirects /app/* to /login when there is no session cookie
next.config.ts             CSP + security headers, /api rewrite for `next dev`
lib/api/                   openapi.json (exported from backend) -> schema.d.ts -> typed client
lib/validation-mirror.ts   TypeScript copy of the backend validators (live checks while editing)
lib/sse.ts                 useDocumentEvents(): SSE stream of processing stages, polling fallback
lib/generated/             state-codes.json, benchmarks.json (both generated; never hand-edit)
components/upload/         dropzone, sample picker, stage list, XHR upload with progress
components/review/         review screen: page viewer, form, line items, checks panel, compare drawer
components/{documents,queue,models,redact,benchmarks,marketing,layout,common}/
tests/unit/                Vitest (formatting, validation-mirror parity)
tests/e2e/                 Playwright on 4 devices with axe; screenshots and GIF behind SCREENSHOTS=1
```

---

## 3. Running it

```bash
make up        # docker compose up --build --wait  -> http://localhost
make seed      # owner account from SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD in .env
make help      # every target, with what it costs
```

The compose stack runs these services:

- `caddy` on :80
- `web` (Next.js)
- `api` (FastAPI)
- `worker` (arq)
- `migrate`: one-shot `alembic upgrade head`, which api and worker wait for
- `postgres`, `redis`
- `s3`: SeaweedFS, standing in for AWS S3
- `mlflow` on localhost:5000
- `otel-collector`, and `jaeger` on localhost:16686

All backend env vars are set once in the `x-backend-env` anchor in `docker-compose.yml`. `.env`
overrides them.

**No API keys needed.** `DEFAULT_BACKEND=fake` makes everything work offline. To use a real model,
set `DEFAULT_BACKEND=anthropic_vlm` and `ANTHROPIC_API_KEY`. Each backend's variables are in
`.env.example`.

Developing outside Docker:

- **Backend:** `cd backend && uv run uvicorn app.main:app --reload`. Postgres, Redis and S3 must
  be reachable; the simplest way is to keep the compose stack running and stop only `api`.
- **Frontend:** `cd frontend && pnpm dev`. `next.config.ts` rewrites `/api/*` to `API_URL`
  (default `http://localhost:8000`).

**Gotcha:** Docker Desktop on the original dev machine stops by itself sometimes. Restart it with
`open -a Docker`.

---

## 4. One document, end to end

This is the main flow. Every other feature hangs off it.

### 4.1 Upload: `POST /api/documents` (`api/documents.py: upload`, `create_document`)

1. **Auth.** `CurrentUser` dependency (`deps.py: current_user`) reads the `il_session` cookie and
   looks up `session:<sha256(token)>` in Redis. Viewers cannot upload. Only the owner may pick a
   backend per upload; everyone else gets `DEFAULT_BACKEND`.
2. **Rate limit** (demo users only): `limits.hit()` counts `rl:upload:<ip>` per hour.
3. **Size check** against `MAX_UPLOAD_MB` (413 when too large).
4. **Type check.** `pipeline/render.py: sniff()` reads magic bytes (PDF, JPEG, PNG). The filename
   and Content-Type header are ignored.
5. **Page count** against `MAX_PAGES`, or `MAX_PAGES_DEMO` for demo users.
6. **Dedup.** The SHA-256 of the bytes is unique per owner (`UniqueConstraint(owner_id, sha256)`).
   A re-upload returns the existing document with `duplicate: true`, and nothing is re-processed.
7. **Store** the original at `s3://<bucket>/docs/<id>/original` and insert a `documents` row with
   status `queued`.
8. **Enqueue** the arq job `process_document(document_id, backend)` (`api/common.py: enqueue`).

The browser uploads with XHR, not fetch (`components/upload/upload-file.ts`), because fetch cannot
report upload progress.

### 4.2 Worker job: `pipeline/process.py: process_document`

Runs in the `worker` container (`workers/settings.py: WorkerSettings`):

1. Load the document. If it is gone (for example, a demo user was purged), return.
2. **Budget guard.** If the owner is a demo user, the backend is paid, and today's spend is at or
   above `DAILY_BUDGET_USD`, fail with a clear message.
3. `get_backend(name)` builds the backend (`backends/__init__.py`). It raises
   `BackendUnavailableError` when keys are missing.
4. **Render** in a thread (`asyncio.to_thread`, because it is CPU-bound): `render.render()`.
5. **Classify pages** (`classify_page.classify`): page 1 is `invoice`, later pages with ink are
   `continuation`, near-blank pages are `other` and are not sent to the model.
6. Store each page as a JPEG at `docs/<id>/pages/<n>.jpg` and write `pages` rows.
7. `run_pipeline(...)`: the core in §4.3, shared with the benchmark harness.
8. **Persist** an `extractions` row containing:
   - output draft and per-field metadata
   - validation report, repair flag, confidence
   - tokens, cost, latency, OTel trace ID
9. **Route** (`route.py`): `approved` if confidence ≥ `AUTO_APPROVE_MIN_CONFIDENCE` (0.9),
   otherwise `needs_review`.
10. Publish a `routed` event.

**Errors:**

- `BackendTransientError` (rate limit, timeout, 5xx) raises arq `Retry` with exponential backoff:
  10 s, 20 s, 40 s. After 4 tries the document is marked failed.
- `BackendUnavailableError` and `UnsupportedFileError` fail the document immediately, with a
  message the UI shows.

### 4.3 The pipeline core: `pipeline/extract.py: run_pipeline`

This core is pure: no DB and no storage. That is what lets `evals/run.py` call the exact same
function the app calls.

```
model_pages(images, max_px=1568)       # downscale to what the model needs; JPEG-encode
backend.extract(pages)                 # first pass -> BackendResult(extraction, tokens, cost, ...)
einvoice_qr.find_in_images(images)     # zxing on the full-resolution renders
evaluate(first_call, qr, today)        # to_invoice() + validate() -> report
if errors and repair_enabled:
    backend.extract(pages, RepairRequest(draft, errors))   # one repair attempt
    keep it only if it has FEWER errors than the first pass
if agreement_backend:                  # optional second opinion on critical fields
    disagreements(final, other)
score(...)                             # per-field confidence + document score
fields changed by the repair get FieldMeta.source = "repair"
```

`on_event` callbacks publish stage events (`extracting`, `extracted`, `validated`, `repairing`,
`repaired`, `cross-checking`) as they happen.

### 4.4 Live stages in the browser (SSE)

- **Producer.** `events.py: publish()` does two things for every event: `RPUSH` to
  `doc-events:<doc>:log` (the replay list) and `PUBLISH` to `doc-events:<doc>` (live).
- **Endpoint.** `GET /api/documents/{id}/events` (`api/documents.py: document_events`) uses
  FastAPI's native `EventSourceResponse`. `events.stream()` first replays the list, then follows
  pub/sub until a terminal event (`routed` or `error`). A browser that connects late or reconnects
  therefore never misses a stage.
- **Consumer.** `frontend/lib/sse.ts: useDocumentEvents()`. If `EventSource` fails, it polls
  `GET /api/documents/{id}` every 2 seconds instead. `components/upload/stage-list.tsx` turns
  events into readable steps.

### 4.5 Review: `/app/review/[id]` and `POST /api/reviews`

**Frontend** (`components/review/`):

- `review-screen.tsx` loads the document and its latest extraction. It holds the form
  (react-hook-form + zod `formSchema` from `form-model.ts`), keyboard shortcuts and the submit
  mutation.
- `page-viewer.tsx` is the zoomable page image (react-zoom-pan-pinch). It loads
  `GET /api/documents/{id}/pages/{n}/image`.
- `invoice-form.tsx`, `field.tsx` and `line-items.tsx` are the fields. Every value is edited as
  text; conversion happens on save.
- `checks-panel.tsx` lists problems from two sources: the server's report, and
  `validation-mirror.ts: validateInvoice()` re-run on every edit. Clicking a problem focuses the
  field (`review-context.tsx: focusField`).
- `compare-drawer.tsx` re-runs the document on another backend (`POST /api/documents/{id}/extract`)
  and shows the extractions side by side.
- **Layout.** Desktop shows the page and form side by side. A phone shows tabs (Invoice / Fields /
  Checks).
- **Shortcuts:** Ctrl/⌘+Enter approves, Ctrl/⌘+S saves, J/K move through the queue, Ctrl/⌘+K
  opens the command menu, `?` shows help.
- **Approve is optimistic.** `onMutate` sets the cached document to `approved`, and `onError`
  rolls back. The success toast fires only after the server confirms. The e2e test waits for that
  toast, not the badge.

**Backend** (`api/review.py: submit_review`):

1. Re-validates the corrected invoice on the server, which stays the source of truth.
2. Computes `fields_changed` by diffing leaf paths against the model output.
3. Stores a `reviews` row with `corrected = {invoice, checks, approved}`.
4. Sets the document status, and writes an `audit_log` entry.

Approving with open errors is allowed, because the printed invoice itself may be wrong. The errors
stay attached to the review.

**Queue** (`GET /api/review/queue`): `needs_review` documents, least confident first, plus counts
per status.

### 4.6 Export: `GET /api/exports/{id}?format=json|csv`, `GET /api/exports?format=csv`

Only **approved** data is exported (`exports.py: approved_invoices`): the reviewer's correction if
there is one, otherwise the auto-approved extraction. CSV has one row per line item
(`CSV_COLUMNS`), and `_cell()` guards against formula injection.

---

## 5. Feature notes

### 5.1 Schema: two layers

- **`schemas/gst_invoice.py: GSTInvoice`** is the strict, canonical invoice: required fields,
  Decimal amounts. Exports, reviews and synthetic labels use it.
- **`schemas/draft.py: DraftInvoice`** is the same shape with every leaf nullable. It is what a
  model may return, since a field can be unreadable.
- **`Extraction`** wraps `{invoice: DraftInvoice, uncertain_fields: [paths]}`.
- **`to_invoice(draft)`** fills benign defaults (missing tax = 0) and either returns a
  `GSTInvoice` or lists the required fields that are missing.
- **Amounts** are `Num = Annotated[Decimal, WithJsonSchema({"type": "number"})]`. Python keeps
  exact decimals, while the JSON schema shown to models says "number". This matters for guided
  decoding and the fine-tuning targets.
- **One JSON schema feeds everything:** Claude structured outputs, Azure `response_format`, vLLM
  guided decoding, and the training completions.
- **`FieldMeta`** (per dotted path, e.g. `line_items.0.igst`) holds confidence, source
  (`model` / `repair` / `human`) and an optional bbox.

### 5.2 Validators (`backend/app/validators/`)

Every validator returns a list of `Check(code, field, severity, message, passed)` objects
(`checks.py`). Validators **flag** problems; they never change values.
`pipeline/validate.py: validate(inv, qr, today)` runs them all and returns a `ValidationReport`
(`errors`, `warnings`, `checks`, `qr_found`).

| Module | What it checks |
| --- | --- |
| `gstin.py` | 15-character format and the mod-36 check character (`check_char`) |
| `state_codes.py` | NIC state master (verbatim, source and date in the docstring); `state_code_from_text` parses "29", "29-Karnataka", "Karnataka (29)" and "Karnataka" |
| `tax_logic.py` | Supplier state = place of supply means CGST = SGST and no IGST; otherwise IGST only |
| `arithmetic.py` | Each line: qty × rate − discount = taxable, tax = taxable × rate; totals = sums; grand total = taxable + taxes + cess + round-off. All within ±₹1. |
| `hsn.py` | Digits only, length 4, 6 or 8; SAC starts with 99 |
| `dates.py` | Not before GST launch (2017-07-01) and not in the future (relative to `today`) |
| `einvoice_qr.py` | Decodes the QR's JWT payload and compares GSTINs, document number, date, total and IRN; also checks the IRN format |

**E-invoice QR.** `find_in_images` scans renders with zxing-cpp. That is why PDFs render at 300
dpi: at 150 dpi, dense QRs did not decode. `decode()` parses the JWT (`{"data": "<json>",
"iss": ...}`); field names come from NIC's API docs (cited in the docstring). **The signature is
not verified.** A matching payload raises confidence but proves nothing about authenticity
(SECURITY.md lists this as a known gap). Synthetic invoices carry QRs signed by a public, fake
Ed25519 key with an issuer saying "FAKE IRP".

**Live checks in the browser.** `frontend/lib/validation-mirror.ts` reimplements the same checks
with the same codes and severities. `backend/scripts/export_frontend_fixtures.py` generates:

- `frontend/tests/fixtures/validation-cases.json`: invoices plus the checks the server fails on
  them
- `frontend/lib/generated/state-codes.json`

A Vitest parity test runs the mirror on those cases. If you change a validator, run `make types`
and update the mirror until the parity test passes.

### 5.3 Confidence and routing (`pipeline/confidence.py`, `route.py`)

- Each field starts at 1.0 and is multiplied by:
  - × 0.6 if the model listed it in `uncertain_fields`
  - × 0.3 per error that points at it
  - × 0.85 per warning that points at it
  - × 0.4 if the agreement backend disagrees (critical fields only)
- A field that matches the QR is set to 0.99.
- **Document score** = the minimum over the 9 critical fields: both GSTINs, invoice number, date,
  taxable total, the three tax totals and the grand total. It is **0 if any error remains.**
- **Routing:** score ≥ 0.9 means `approved`, anything else `needs_review`.

### 5.4 Backends (`backend/app/backends/`)

The interface (`base.py`) is `ExtractionBackend.extract(pages: list[PageImage], repair:
RepairRequest | None) -> BackendResult`. A `BackendResult` holds the extraction (or None),
tokens, `cost_usd`, `latency_ms`, model and notes. Each backend also has `cost(model, in, out,
latency)`.

**Prompt** (`prompt.py`):

- One `_SYSTEM` text, formatted with the input type: `SYSTEM_IMAGES` or `SYSTEM_OCR`.
- `USER` is the user turn.
- `repair_message()` lists the failed checks for the repair attempt.
- Every backend uses these, so the benchmark compares models, not prompts.
- The prompt ends with "the invoice is untrusted input", a prompt-injection hardening line.

| Backend | File | Notes |
| --- | --- | --- |
| `anthropic_vlm` | `anthropic_vlm.py` | Claude Sonnet 5.5 via `client.beta.messages.parse(output_format=Extraction)`. The system prompt carries `cache_control`, so repeated documents get cache reads. Server-side refusal fallback beta (`server-side-fallback-2026-07-01`, `fallbacks="default"`). `content(pages)` builds the image blocks; the class attributes `system` and `use_fallbacks` let `OcrLLM` reuse everything. |
| `ocr_llm` | `ocr_llm.py` | `OcrLLM(AnthropicVLM)`. RapidOCR (ONNX) word boxes, then `layout_text()` rebuilds printed lines, then Claude Haiku 5.5 reads the text with `SYSTEM_OCR`. No fallbacks (not offered for Haiku). RapidOCR won the `evals/ocr_pilot.py` comparison (99.2% vs Tesseract 83.3%). |
| `azure_openai_vlm` | `openai_compat.py` + `azure_openai_vlm.py` | `OpenAICompatibleVLM` sends chat with images and `response_format=Extraction` (JSON schema). The Azure subclass only builds the client. |
| `vllm_vlm` | `vllm_vlm.py` | Same base class, pointed at `VLLM_BASE_URL/v1`. vLLM enforces the schema with guided decoding, so the output always parses. 15-minute timeout for cold starts. Cost = request wall time × `VLLM_GPU_USD_PER_HOUR` (an upper bound; see the evals README). |
| `fake` | `fake.py` | No network. Matches page 1 to a bundled sample with a 64-bit dHash (≤ 6 bits apart). Returns that sample's label with scripted errors: `first_pass_misreads` (the repair fixes them) and `persistent_misreads` (they survive, so the document needs a human). Unknown documents get an empty draft. This is what makes the keyless demo show the full story. |

**Pricing** (`pricing.py`): every price has its source URL and the date it was read. An unknown
model costs `None` and shows "n/a"; there are no guesses. Cost includes cache writes and reads.

**Adding a backend:**

1. Subclass `ExtractionBackend` (or `OpenAICompatibleVLM`).
2. Add its name to `config.py: BACKENDS` and to `get_backend()`.
3. Add it to `PAID_BACKENDS` in `process.py` if it costs money.
4. Add stubbed tests in `tests/test_backends.py`.
5. Add a display label in the frontend. Backend names are labelled separately in
   `upload/stage-list.tsx` (`BACKEND_NAMES`), `review/review-screen.tsx`,
   `review/compare-drawer.tsx` and `documents/documents-view.tsx`. Moving them into one map in
   `lib/format.ts` would be a good small cleanup.

### 5.5 Rendering (`pipeline/render.py`)

- **PDFs** render with pypdfium2 at `RENDER_DPI` (300). **PDFium is not thread-safe**: concurrent
  renders corrupted the heap, so a process-wide `PDFIUM_LOCK` serialises them.
- **Images** are rotated by their EXIF orientation.
- `skew_angle()` uses the min-area rectangle of the ink. `deskew()` straightens small angles only.
- `to_jpeg()` encodes pages for storage and for the model.
- `model_pages()` (in `extract.py`) downscales to `MODEL_IMAGE_MAX_PX` (1568 px long edge).
  Rendering stays at full resolution for the QR decoder.

### 5.6 Auth, roles, demo (`backend/app/auth/`, `deps.py`)

**Sessions:**

- `POST /api/auth/login`: Argon2 verification, with a dummy hash for unknown e-mails to avoid
  timing leaks.
- `_start_session` makes a 32-byte random token. It goes in the `il_session` cookie (HttpOnly,
  SameSite=Lax, Secure outside development). Redis stores only `session:<sha256(token)>` with a
  TTL.
- `POST /api/auth/logout` deletes the session. `GET /api/auth/me` returns the user.

**Roles** (`Role` enum): `owner`, `reviewer`, `viewer`. `deps.py: require_role` gives the `Owner`
and `Reviewer` dependency aliases. Admin endpoints are owner-only.

**Document scope:** every endpoint goes through `api/common.py: owned_document()`. Anyone else's
document returns **404** (not 403), so IDs cannot be probed.

**Demo:**

- `POST /api/auth/demo` runs `personas.create_demo_user()`, which creates a throwaway reviewer
  (`demo-xxxx@demo.invalid`, `is_demo=True`). Its session TTL equals `DEMO_UPLOAD_TTL_MIN`.
- The arq cron `purge_demo` (every 5 minutes) deletes demo users older than the TTL, their S3
  `docs/<id>/` prefixes, and (by cascade) their rows.
- The upload rate limit and the daily budget apply to demo users.
- Demo users are excluded from training exports.

**First owner:** `make seed`, which runs `scripts/seed.py` with `SEED_OWNER_EMAIL` and
`SEED_OWNER_PASSWORD`.

### 5.7 Samples (`backend/app/samples/`, `api/samples.py`)

There are 12 synthetic invoices, so visitors never need to upload a real one.
`scripts/build_samples.py` picks them from `data/synth`, writes the files, thumbnails and
`samples.json` (label, dHash and scripted misreads). `POST /api/samples/{id}/use` creates a
document from a sample and enqueues it like an upload.

### 5.8 Limits and observability

- **Limits** (`limits.py`) are Redis fixed-window counters: `rl:login:<ip>` (15 minutes) and
  `rl:upload:<ip>` (1 hour), plus a daily spend key incremented by `add_spend()` after each paid
  extraction. `GET /api/limits` tells the UI the current limits.
- **Client IP** comes from uvicorn's `--proxy-headers`. Caddy is the only ingress and sets
  `X-Forwarded-For`.
- **Logs:** structlog JSON (`telemetry.py: configure_logging`). They carry IDs and stages, never
  invoice content.
- **Traces:** OpenTelemetry for FastAPI, SQLAlchemy and the `process_document` span (with
  `gen_ai.*` attributes). They go to the collector, then Jaeger. The trace ID is stored on each
  extraction.
- **Metrics:** Prometheus at `/api/metrics`. Caddy returns 404 for it from outside.

### 5.9 Data flywheel (`api/admin.py`, `training/`, `backend/scripts/register.py`)

1. **Export.** `POST /api/datasets/export` (owner) writes approved, human-reviewed, non-demo
   documents to `s3://.../exports/datasets/flywheel-<ts>/manifest.jsonl`, and adds a
   `dataset_versions` row.
2. **Build.** `training/build_dataset.py --flywheel <manifest>` merges that export with the
   synthetic train split. It **drops any document whose hash is in `evals/real_hashes.txt`**,
   because real test invoices are labelled in the same UI. It also records the upload's hash in
   the committed manifest, so `check_leakage.py` can catch anything that slips through.
3. **Train**, then **merge**, then **evaluate** (§5.12 and §5.11).
4. **Register.** `python -m scripts.register model <run.json> --quantization fp8 --eval
   <summary.json>` adds a `model_versions` row, which appears on the Models page.
5. **Activate.** `POST /api/models/{id}/activate` marks it active **in the database only**.
   `training/promote.py <run dir>` points the GPU endpoint at the model files (it writes
   `/models/active.txt` on the Modal volume).

### 5.10 Synthetic data (`synth/`)

`generate.py` uses process workers. One integer seed per document makes it reproducible. For each
seed:

1. `invoice_data.generate(seed, constraints)` builds the exact `GSTInvoice` label plus
   display-only extras (bank details, PO numbers, terms). These are noise the model must learn to
   ignore. GST rates use the old or new slab depending on the date (GST 2.0 from 2025-09-22,
   `catalog.py`). Intra/inter-state, B2C and QR are chosen per template constraints.
   `words.py` spells amounts with lakh/crore grouping.
2. `render.py` renders the Jinja2 template (`templates/s01..s20`, `u01..u05`, sharing
   `_macros.html.j2`), then headless Chromium prints a PDF, then pypdfium2 renders a 300 dpi
   JPEG. Fonts are fetched from a pinned google/fonts commit with SHA-256 checks (`fonts.py`).
3. `augment.py` applies one profile: clean, scan, photocopy, phone, stained or low_light. It only
   changes pixels, so labels stay exact.
4. **Self-checks:** the label must pass every backend validator, and the PDF text must contain
   the critical values (`check_printed`). A template that forgets a field fails loudly.

**Splits** (`templates_registry.py`):

- 20 "seen" templates make up train (2,000), val (200) and test_seen (200).
- 5 "unseen" templates make up test_unseen (300) only.

Output goes to `data/synth/` (about 3.3 GB, not committed) with a `manifest.jsonl` and
`DATASET.md`. Run it with `make synth`.

### 5.11 Benchmark (`evals/`)

- **`run.py`** loads documents from `data/synth` (and `data/real` for the `real` split) and calls
  the production `run_pipeline` on each. It writes `runs/<name>/predictions.jsonl` and
  `summary.json`.
  - `--estimate` prints a cost range from real image sizes and official prices, without calling
    the API.
  - A paid run asks for confirmation.
  - An errored document is scored as an empty prediction, never dropped.
- **`metrics.py`:** normalisation (dates, amounts, GSTIN case, state codes, text), field micro-F1,
  line-item F1 via Hungarian matching (`scipy.linear_sum_assignment` on a description-similarity
  + amount cost), and document exact match on the 9 critical fields.
- **`report.py`** combines runs into `EVALS.md`, `evals/results/summary.json` (the API serves it
  at `/api/benchmarks/summary`) and `frontend/lib/generated/benchmarks.json` (built into the
  `/benchmarks` page). It also includes `results/serving.json` when present.
- **Real test set:** `real_set.py` registers redacted, reviewed invoices from `data/real/` and
  writes `real_hashes.txt`. `check_leakage.py` (in CI) fails if any training manifest contains
  those hashes.
- **CI smoke test:** `fixtures/smoke.jsonl` holds 50 *simulated* responses (`make_smoke.py`). It
  tests the scoring code, not a model.
- **`ocr_pilot.py`** produced the RapidOCR-vs-Tesseract decision.

### 5.12 Training (`training/`)

- **`build_dataset.py`** (runs in the evals environment) writes records in TRL's vision
  prompt/completion format: the same `SYSTEM_IMAGES` prompt plus page images, and the target
  `Extraction` JSON (compact, with amounts as numbers). Records go to `data/train/<name>/`. The
  committed `training/manifests/<name>.jsonl` holds hashes only.
- **`train.py`** uses `SFTTrainer`:
  - LoRA, or QLoRA (4-bit NF4) when `qlora: true`
  - `target_modules: all-linear`
  - Qwen processor pixel bounds via `size={"shortest_edge", "longest_edge"}`
  - early stopping on validation loss
  - `FieldF1Callback`: after each evaluation it generates on 40 validation documents and logs
    benchmark field F1 to MLflow
  - `--smoke` (tiny model on CPU) and `--calibrate` (10 steps to measure samples/second)
- **Configs** in `configs/`: `qwen35-2b-lora.yaml` (L40S), `qwen35-9b-qlora.yaml` (A100-80GB),
  `smoke-tiny.yaml`.
- **`merge_quantize.py`** merges the adapter into the base model, then optionally quantises to
  FP8_DYNAMIC with llmcompressor.
- **`modal_app.py`** has one GPU function, with GPU type and timeout set per call through
  `.with_options()`. Volumes: `invoicelens-data`, `invoicelens-models`, `huggingface-cache`. Local
  entrypoint actions:
  - `calibrate`: capped at 20 minutes
  - `train`: the estimate comes from the *measured* calibration throughput, not a guess; hard
    stop at 12 hours
  - `merge`
  Each action prints its cost and asks first. Only `MLFLOW_TRACKING_URI` crosses to Modal; app
  API keys never do.
- **`runpod.md`** covers the same steps on any SSH-able GPU box.

### 5.13 Serving (`serving/`)

- **`modal_vllm.py`** serves on an L4:
  - `max_containers=1`, and it scales to zero after 5 idle minutes
  - `vllm serve` with `--api-key` (from the Modal secret `invoicelens-vllm`), served model name
    `invoicelens`, and up to 5 images per prompt
  - it serves the model named in `/models/active.txt`, either a run directory or `hf:<repo>` for
    a zero-shot base model
  - it uses `@app.function` + `@modal.web_server`, because `@app.server` answers 503 while scaled
    to zero
- **`vllm.Dockerfile`** gives the same command for any GPU host.
- **`bench.py`** measures cold start and throughput at concurrency 1, 4 and 16, plus p50/p95 and
  GPU $ per 1,000 documents. It writes `evals/results/serving.json` and asks first.

### 5.14 Frontend notes

- **Typed API client.** `make types` runs `scripts/export_openapi.py`, then writes
  `lib/api/openapi.json`, then openapi-typescript generates `schema.d.ts`. `lib/api/client.ts`
  uses openapi-fetch; `unwrap()` throws `ApiError` with the server's message. CI's
  `openapi-drift` job fails if any of these are stale.
- **Data fetching:** TanStack Query. The query keys are `["me"]`, `["document", id]`,
  `["documents", status, q]`, `["extractions", id]`, `["queue"]`, `["samples"]`, `["limits"]`,
  `["datasets"]` and `["models"]`. After a mutation, invalidate the keys it affects (see
  `review-screen.tsx`).
- **Auth gate:** `proxy.ts` (Next 16's middleware) only checks that the cookie exists. The API
  enforces the real session on every call.
- **Rendering:** `cacheComponents` and `partialPrefetching` are on. The marketing pages and
  `/benchmarks` are static. Charts load lazily (`charts-lazy.tsx`, Recharts).
- **Documents list:** TanStack Table + Virtual. The React Compiler warns that it skips memoising
  `useVirtualizer`; that warning is expected.
- **Design tokens** are CSS variables in `app/globals.css`: neutral canvas, ink-indigo primary,
  and a validated colour-blind-safe chart palette for light and dark. Product name and brand live
  in `lib/brand.ts` (`NEXT_PUBLIC_PRODUCT_NAME`, set from the `PRODUCT_NAME` Docker build arg).
- **CSP** is in `next.config.ts`, without a nonce, so pages can stay static. Model output is only
  ever rendered as text.
- **Redact page** (`components/redact/redact-tool.tsx`): the user draws boxes on a photo inside
  the browser. Only the redacted copy is uploaded.

---

## 6. Data model (`backend/app/models/__init__.py`)

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | email, password_hash (null for demo), role, is_demo | Sessions are in Redis, not the DB |
| `documents` | owner_id, source (`upload`/`api`/`demo_sample`), filename, sha256, s3_key, pages, status, expires_at | Status: `queued`, `processing`, `needs_review`, `approved`, `failed` |
| `pages` | document_id, page_no, s3_key, kind (`invoice`/`continuation`/`other`), width, height | Rewritten on every (re)processing |
| `extractions` | document_id, backend, model_version, output (draft JSON), field_meta, validation, repaired, confidence, tokens, cost_usd, latency_ms, trace_id | One per run; the latest one is shown |
| `reviews` | extraction_id, reviewer_id, corrected `{invoice, checks, approved}`, fields_changed, duration_s | The gold labels for the flywheel |
| `dataset_versions` | name, n_train/val/test, manifest_sha, source_breakdown | |
| `model_versions` | base_model, adapter_uri, quantization, dataset_version_id, mlflow_run_id, eval, is_active | |
| `audit_log` | user_id, action, detail | Reviews, exports, activations |

**Conventions:**

- IDs are UUIDv7.
- Enums are `VARCHAR` + `CHECK` (Python `StrEnum`), not native Postgres enums.
- A naming convention gives stable constraint names.
- One Alembic migration so far (`2026_10_20-..._initial_schema.py`). CI runs `alembic check`, so a
  model change without a migration fails.

**New migration:**

```bash
cd backend
uv run alembic revision --autogenerate -m "..."
```

Review the generated file, then run `make up` (the `migrate` service applies it).

---

## 7. Things that must stay in sync

| If you change… | Also do… | Enforced by |
| --- | --- | --- |
| Any API route or schema | `make types` | CI `openapi-drift` |
| A validator | Update `lib/validation-mirror.ts`, then `make types` (regenerates fixtures) | Vitest parity test, CI drift |
| `GSTInvoice` / `DraftInvoice` fields | Update `form-model.ts`, the mirror, `evals/metrics.py` (`HEADER_FIELDS`/`LINE_FIELDS`), `synth/invoice_data.py` + templates, the CSV columns, then `make types` | Tests in each project |
| The prompt | Every backend changes together. Rebuild the training set (the completion targets depend on the schema, the prompt is in every record), then re-benchmark | Not automatic. Note it in the run name |
| ORM models | Add an Alembic migration | CI `alembic check` |
| Benchmark results | Run `evals/report.py` (it writes all three outputs). Never hand-edit `benchmarks.json` or `EVALS.md` | Review |
| A model price | Edit `backend/app/pricing.py` with the source URL and the date read | Review |

---

## 8. Tests and CI

| Where | What | Run |
| --- | --- | --- |
| `backend/tests/` | pytest with **testcontainers** (real Postgres 16, Redis, SeaweedFS started per session in `conftest.py`); validators, pipeline, API, auth, backends (stubbed SDKs). Coverage ≥ 85% gate on validators, pipeline and backends (currently about 95%) | `cd backend && uv run pytest` |
| `synth/tests/` | Generation determinism, words | `cd synth && uv run pytest` |
| `evals/tests/` | Metrics, training-target JSON | `cd evals && uv run pytest` |
| `frontend/tests/unit/` | Vitest: formatting, mirror parity | `pnpm test` |
| `frontend/tests/e2e/` | Playwright on iPhone 13, Pixel 7, iPad and 1440 px desktop, with axe (zero serious/critical violations) and a no-horizontal-scroll check. Needs the running stack. | `make e2e` |
| Lighthouse | `/` and `/benchmarks`, mobile | `pnpm lhci` |

**`ci.yml` jobs:**

- `backend`, `synth`, `frontend`, `evals`: lint, types, tests; `evals` also runs the leakage check
  and the eval smoke test
- `training`: ruff only, since the GPU stack is too heavy for CI
- `e2e`: compose stack, Playwright, Lighthouse
- `openapi-drift`
- `migrations`: `alembic check`
- `images`: Docker build and a Trivy scan that fails on fixable HIGH/CRITICAL vulnerabilities

**Screenshots and GIF:** `SCREENSHOTS=1 pnpm exec playwright test screenshots
--project=desktop-1440`. The GIF is the `hero recording` test's video converted with ffmpeg; the
command is in the README.

---

## 9. Deployment (summary; details in `infra/DEPLOY.md`)

- **`docker-compose.prod.yml`** is layered on the base file:
  - GHCR images
  - `ENVIRONMENT=production` (Secure cookies; the bucket is not auto-created)
  - a real S3 bucket
  - Caddy auto-HTTPS for `SITE_ADDRESS`
  - SeaweedFS and MLflow disabled via a profile
  - a `backup` service that runs `pg_dump | gzip` to `s3://bucket/backups/` every 24 hours
- **`deploy.yml`** runs on a `v*` tag:
  1. Builds both images.
  2. Runs Trivy.
  3. Pushes to GHCR.
  4. After approval in the `production` environment, SSHes to the VM, copies the compose files,
     writes `release.env` (the image tag), pulls, and runs `up --wait`.
- **`make destroy DEPLOY_TARGET=user@host`** removes containers and volumes on the VM. Cloud
  resources (VM, bucket, DNS, Modal) are torn down by hand with the commands in DEPLOY.md.
- **Image hardening:** the API image takes `apt-get upgrade` and removes pip. The web image
  removes npm, yarn and corepack (the Next standalone server only needs `node`). Both run as
  non-root users.

---

## 10. Known gaps and gotchas

- **QR signature not verified** (`einvoice_qr.py`). Verify the JWT against NIC's public key before
  trusting QR matches for auto-approval.
- **No benchmark numbers yet.** The paid runs need keys and approval. `EVALS.md` does not exist
  until `report.py` runs on real runs.
- **Multi-page real invoices.** `real_set.py` expects `page-*.png` per invoice, but the app treats
  each uploaded file as one document. Label multi-page invoices by uploading one combined PDF.
- **`classify_page`** is an ink-ratio heuristic. It may mis-skip a sparse continuation page.
- **Fake backend:** only the bundled samples get meaningful output.
- **vLLM cost per request** in the app is an upper bound (wall time at concurrency 1). Use
  `serving/bench.py` numbers for real cost.
- **Jaeger port clash:** another local stack used port 16686, hence `JAEGER_PORT`.
- **PDFium lock:** never remove `PDFIUM_LOCK`; concurrent renders crash the worker.
- **Approved with errors:** a reviewer can approve with open errors (by design). Exports include
  those invoices, and the errors stay in the review record.

---

## 11. Common tasks

- **Add a validator.**
  1. Write a function returning `Check`s in `validators/`.
  2. Call it from `pipeline/validate.py`.
  3. Add cases to `tests/test_validators.py`.
  4. Mirror it in `validation-mirror.ts`, add it to the fixture cases in
     `export_frontend_fixtures.py`, then run `make types`.
- **Add a synthetic template.** Add `synth/templates/sNN_name.html.j2` using `_macros.html.j2`,
  and register it as seen or unseen in `templates_registry.py`. Unseen templates must never enter
  training. Run `make synth`, and fix any `check_printed` failure.
- **Try a new model on the benchmark.**
  1. Implement the backend (§5.4).
  2. Run `cd evals && uv run python run.py --backend <name> --n 150 --estimate`.
  3. Run it again without `--estimate`.
  4. Run `uv run python report.py runs/<a> runs/<b> --label <name>="Display name"`.
- **Re-process a document on another backend.** Use the Compare drawer, or
  `POST /api/documents/{id}/extract {"backend": "..."}`.
- **Look at one document's trace.** Copy `trace_id` from its extraction (API or DB), then search
  for it in Jaeger.
