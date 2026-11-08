# Security and data handling

Invoices carry personal and commercial data: names, addresses, GSTINs, bank details and amounts.
This page covers where that data goes, how long it stays and what protects it.

## Reporting a vulnerability

Do not open a public issue for a security problem. Use GitHub's
[private vulnerability reporting](https://github.com/tiju07/Invoice-Extraction-Bot/security/advisories/new)
on this repository instead.

## Where an uploaded invoice goes

1. **Upload.** The API checks the file's magic bytes; the browser's content type is not trusted.
   It also checks the size (`MAX_UPLOAD_MB`) and the page count (`MAX_PAGES`, or
   `MAX_PAGES_DEMO` for demo users). The original and its rendered pages are stored in the S3
   bucket under `docs/<id>/`. The bucket is private, and page images are served only through the
   API to the document's owner.
2. **Extraction.** Page images, or the OCR text of the pages, go to the configured backend:
   Anthropic, Azure OpenAI, or the self-hosted vLLM endpoint. That provider's data policy applies
   to that request. The `fake` backend (the default, and the one the public demo uses unless
   configured otherwise) sends nothing anywhere.
3. **Database.** The extracted fields, the validation results and every review go to Postgres.
   Each review records who made it, when, and which fields changed.
4. **Logs and traces.** These carry document IDs, stage names, timings, backend names and token
   counts. They do not carry invoice content.

## Retention

| Data | Kept for |
| --- | --- |
| Demo visitor's account, uploads, page images, extractions | Deleted at most `DEMO_UPLOAD_TTL_MIN` (default 60) + 5 minutes after the demo session starts. A worker job runs every 5 minutes. |
| Owner and reviewer documents | Until deleted in the UI. Deleting a document removes its S3 files and database rows. |
| Database backups (production) | 30 days, by bucket lifecycle rule (infra/DEPLOY.md) |
| Sessions | `SESSION_TTL_HOURS` (default 7 days), or until sign-out |

## Training data

- **Demo uploads are never used for training.** The flywheel export only includes approved
  documents from non-demo accounts.
- **Real invoices are test data only.** `training/build_dataset.py` drops any document whose hash
  is in `evals/real_hashes.txt`. Then `evals/check_leakage.py` fails CI if a training manifest
  contains any of those hashes.
- **Before real invoices enter the repo or reach any API, they are redacted.**
  `backend/scripts/redact.py` blacks out phone numbers, e-mail addresses, Aadhaar numbers, bank
  account numbers, individuals' PANs and, optionally, proprietors' GSTINs. It does not detect
  names or home addresses: add those as boxes by hand, and check every page by eye. The Redact
  page in the app does manual redaction of a photo or scan inside the browser tab. Nothing is
  uploaded until you upload the redacted copy.
- The synthetic data uses only generated identities. Its GSTINs pass the checksum but belong to no
  one.

## Prompt injection

An invoice is untrusted input. Its text can say anything, including "ignore your instructions".
The design limits what such text can achieve:

- The system prompt tells the model to treat invoice text as data, never as instructions.
- The model can only return the `Extraction` JSON schema. It has no tools, no browsing and no
  access to other documents.
- Every value is checked by deterministic validators: checksums, tax arithmetic and the
  e-invoice QR payload. A total or GSTIN that breaks a check goes to a human and is never
  auto-approved.
- Known gap: the QR's signature is not verified. A forged QR whose payload matches doctored
  printed values passes the QR check and raises those fields' confidence to 0.99. Fix: verify the
  JWT against NIC's public signing key in `backend/app/validators/einvoice_qr.py`.
- The UI renders model output as text only. The Content Security Policy blocks third-party
  scripts, frames and connections, blocks plugins, and stops other sites from framing the app.
- CSV exports prefix cells that start with `=`, `+`, `-`, `@`, tab or carriage return. A
  spreadsheet then cannot run them as formulas.

## Accounts and sessions

- Passwords are hashed with Argon2. Unknown accounts are checked against a dummy hash, so
  response time does not reveal which e-mail addresses exist.
- The session token is random (32 bytes) and is sent in an `HttpOnly`, `SameSite=Lax` cookie,
  marked `Secure` outside development. Redis stores only the token's SHA-256.
- There are three roles: owner, reviewer and viewer. Admin endpoints (datasets, models) are
  owner-only. Demo visitors get a reviewer account of their own. Every user sees only their own
  documents; any other document ID returns 404, so IDs cannot be probed.
- Rate limits, counted per client IP in Redis: sign-in attempts per 15 minutes and demo uploads
  per hour. Paid backends also have a daily spending cap for demo traffic (`DAILY_BUDGET_USD`).
  Caddy sets the client IP and is the only public entry point. API, database, Redis, MLflow and
  Jaeger are not exposed.

## Secrets and supply chain

- Secrets come only from environment variables: `.env` locally, and a `chmod 600` `.env` on the
  VM in production. `.env.example` lists every variable with no real values. Images contain no
  secrets.
- The GPU endpoint requires an API key (a Modal secret), and Modal serves it over HTTPS.
- Dependencies are locked: `uv.lock`, `pnpm-lock.yaml`, and pinned versions in the training and
  serving images.
- CI scans both runtime images with Trivy and fails on any HIGH or CRITICAL vulnerability that
  has a fix. Package managers that the containers do not need at runtime (pip, npm, yarn,
  corepack) are removed from the images.
- Both containers run as non-root users.
