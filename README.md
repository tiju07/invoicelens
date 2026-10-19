# InvoiceLens

Upload Indian GST invoices (PDF, scan or phone photo) and get validated, schema-locked JSON
that an accounting system can use. v2 compares a fine-tuned small open vision-language model
with frontier APIs. It is a rebuild of this repo's v1.

> **Status:** v2 is in progress. Phase 1 (scaffold, auth, compose stack, CI) is done.
> Extraction, validation and the review UI arrive in later phases. This README lists only what
> exists today.

## v1 → v2

[v1](https://github.com/tiju07/Invoice-Extraction-Bot/tree/v1.0.0) (tag `v1.0.0`, branch `v1`)
was a Streamlit app. It pulled the text out of PDFs, asked Azure OpenAI for a handful of fields
and parsed the reply with `eval()`.

v2 replaces it on `main` with:

- a FastAPI backend, Postgres, Redis and arq workers, and S3-compatible storage
- a Next.js review UI
- a typed GST schema with deterministic validators (GSTIN checksum, tax logic, arithmetic)
- several interchangeable extraction backends, one of them a LoRA-fine-tuned open VLM
- a published benchmark

## Quickstart

Requires Docker.

```bash
cp .env.example .env    # optional; set SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD to create an owner
make up                 # http://localhost (MLflow on :5000, Jaeger on :16686, both localhost-only)
make seed               # create the owner account from .env
```

To try it without an account, use **Try the demo** on the sign-in page. Each demo visitor gets a
private reviewer sandbox, and it is deleted after `DEMO_UPLOAD_TTL_MIN` minutes.

If ports 80, 5000 or 16686 are already taken, change `HTTP_PORT`, `MLFLOW_PORT` or
`JAEGER_PORT` in `.env`.

## Layout

| Path | What |
|---|---|
| `backend/` | FastAPI API, SQLAlchemy models, Alembic migrations, arq worker (`uv`) |
| `frontend/` | Next.js App Router UI (`pnpm`) |
| `infra/` | Caddy and OpenTelemetry collector config |

Local S3 runs on [SeaweedFS](https://github.com/seaweedfs/seaweedfs), because MinIO stopped
publishing community Docker images in October 2025. The app only uses the S3 API, so production
uses AWS S3.

## Development

```bash
make test    # backend: ruff, mypy, pytest (testcontainers); frontend: eslint, prettier, tsc, build
make types   # regenerate the typed frontend API client from the backend OpenAPI schema
```
