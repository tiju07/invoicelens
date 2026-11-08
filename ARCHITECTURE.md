# Architecture

## System

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| caddy[Caddy]
  caddy -->|/api/*| api[FastAPI]
  caddy -->|everything else| web[Next.js]
  api --> pg[(Postgres)]
  api --> redis[(Redis)]
  api --> s3[(S3 bucket)]
  api -->|enqueue| redis
  redis -->|arq jobs| worker[Worker]
  worker --> pg
  worker --> s3
  worker -->|stage events, pub/sub| redis
  worker --> backends{{Extraction backend}}
  backends --> claude[Anthropic API]
  backends --> azure[Azure OpenAI]
  backends --> vllm[vLLM on a scale-to-zero GPU]
  backends --> ocr[RapidOCR + Claude Haiku]
  api & worker -.->|OTLP| otel[OTel collector] -.-> jaeger[Jaeger]
```

One `docker-compose.yml` runs everything locally, with SeaweedFS standing in for S3 and MLflow
for training runs. `docker-compose.prod.yml` swaps in pre-built images, a real bucket,
automatic HTTPS and nightly backups ([infra/DEPLOY.md](infra/DEPLOY.md)).

| Directory | Contents |
| --- | --- |
| `backend/` | FastAPI app, SQLAlchemy models, Alembic migrations, arq worker, validators, backends |
| `frontend/` | Next.js App Router: landing page, benchmarks, upload, documents, review, queue, models, redact |
| `synth/` | Synthetic invoice generator: 25 templates, Playwright rendering, scan/photo augmentations |
| `evals/` | Benchmark runner, metrics, report, real-test-set tools, leakage check |
| `training/` | Dataset builder, LoRA/QLoRA trainer, merge + FP8, Modal runner |
| `serving/` | vLLM endpoint on Modal, Dockerfile for any GPU host, serving benchmark |
| `infra/` | Caddyfile, OpenTelemetry collector config, deploy guide |

## One document, end to end

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant W as Worker
  participant M as Model backend
  B->>A: POST /api/documents (file)
  A->>A: magic-byte sniff, size and page limits, rate limit
  A->>A: store original in S3, enqueue job
  A-->>B: 201 {id}
  B->>A: GET /api/documents/{id}/events (SSE)
  W->>W: render pages at 300 dpi, fix rotation and skew
  W->>W: classify pages, decode e-invoice QR
  W->>M: page images (≤1568 px) + system prompt + schema
  M-->>W: Extraction JSON
  W->>W: validate (GSTIN, tax logic, arithmetic, HSN, dates, QR)
  opt errors found
    W->>M: one repair request listing the failed checks
    M-->>W: corrected JSON (kept only if it has fewer errors)
  end
  W->>W: per-field confidence, route
  W-->>B: stage events throughout (via Redis pub/sub)
  Note over W: confidence ≥ 0.9 and no errors: approved. Otherwise: needs review
```

**Stage events.** These are Redis pub/sub messages, also appended to a short Redis list. A browser
that connects late, or reconnects, replays what it missed before switching to live events.

**Rendering.** PDFs are rendered with PDFium at 300 dpi. Below that, the dense QR codes on
e-invoices do not decode. PDFium is not thread-safe, so one process-wide lock serialises renders.
Photos are rotated by their EXIF orientation and deskewed.

**Validation.** Every check is a small pure function that returns `Check` objects (field, severity,
message). The same rules are mirrored in TypeScript (`frontend/lib/validation-mirror.ts`), so the
review screen re-checks as you type. Shared fixtures generated from the backend keep the two in
step.

**Confidence.** Each field starts at 1.0 and is multiplied down by evidence against it:

| Evidence | Factor |
| --- | --- |
| The model flagged the field as uncertain | × 0.6 |
| A validation error points at the field | × 0.3 |
| A validation warning points at the field | × 0.85 |
| A second backend disagrees on a critical field | × 0.4 |

A field that matches the e-invoice QR payload is set to 0.99. The QR's signature is not
verified yet (see SECURITY.md). The document score is the lowest score
among the nine critical fields, and 0 while any error remains. Auto-approval needs at least
`AUTO_APPROVE_MIN_CONFIDENCE`, which defaults to 0.9.

## Backends

All backends implement `ExtractionBackend.extract(pages, repair=None)`. They share one prompt
(`backend/app/backends/prompt.py`) and one output schema, so a benchmark compares models, not
prompts.

| Backend | How it gets structured output | Cost basis |
| --- | --- | --- |
| `anthropic_vlm` | `messages.parse` with the Pydantic schema. The system prompt is cached. If the model refuses, the API retries on a fallback model (server-side fallback beta). | Tokens × official price |
| `azure_openai_vlm` | `response_format` JSON schema | Tokens × your deployment's price |
| `ocr_llm` | RapidOCR text with layout, then Claude Haiku with the same schema | Tokens × official price |
| `vllm_vlm` | `response_format` JSON schema, enforced by vLLM's guided decoding | GPU seconds × GPU price |
| `fake` | Recorded answers for the bundled samples, with deliberate misreads to show the review flow | Free |

## Data model

- `users`. Sessions are not a table: they live in Redis, keyed by token hash.
- `documents` belong to one owner. A document has `pages`.
- A document has one or more `extractions`. Each records backend, model, output, per-field
  confidence, validation results, tokens, cost, latency and trace ID.
- `reviews`: the corrected invoice, the reviewer, and which fields changed. These are the gold
  labels for the data flywheel.
- `dataset_versions` and `model_versions` track the training side.
- `audit_log` records exports and other owner actions.

IDs are UUIDv7, so they sort by creation time. Enums are `VARCHAR` with `CHECK` constraints
rather than native Postgres enums, which keeps migrations simple. Every schema change is an Alembic
migration, and CI fails if the models and migrations drift (`alembic check`).

## Frontend

The App Router uses `cacheComponents`. Marketing pages and the benchmark page are static. App pages
fetch through TanStack Query with a typed client generated from the backend's OpenAPI schema
(`make types`), and CI fails if the generated client is stale.

The review screen puts the zoomable page and the form side by side on desktop, and in tabs on a
phone. Keyboard shortcuts approve (Ctrl/⌘ + Enter), save (Ctrl/⌘ + S) and move through the queue
(J / K). Approval is optimistic.

## Data flywheel

1. Reviewers correct and approve extractions in the UI.
2. The owner exports approved, non-demo reviews as a dataset version.
3. `training/build_dataset.py` combines the export with the synthetic data and drops any real test
   invoice.
4. Fine-tune on Modal, merge, quantise to FP8, then benchmark on the same test sets.
5. Register the model and activate it on the Models page.
6. `training/promote.py` points the GPU endpoint at the new model files.
