# Benchmark method

Every number in `EVALS.md` and on `/benchmarks` comes from `run.py` executing a backend on
documents it never trained on, scored by `metrics.py`. `report.py` only formats those results.
Nothing is typed in by hand.

## Test sets

| Split | Documents | What it measures |
| --- | ---: | --- |
| `test_seen` | 200 | Synthetic invoices from the 20 templates used in training (new data, familiar layouts) |
| `test_unseen` | 300 | Synthetic invoices from 5 held-out templates no model was trained on |
| `real` | user supplied | Real invoices, redacted, labelled by a person in the review UI |

The synthetic sets are described in [synth/DATASET.md](../synth/DATASET.md). Each document is
rendered at 300 dpi, then degraded with one of six profiles (clean, scan, photocopy, phone,
stained, low light). The gap between `test_seen` and `test_unseen` shows how much a model
memorised layouts. The fine-tuned model is the one at risk here, so the gap is reported for every
backend.

**Real invoices.** You add them, never this repo. `backend/scripts/redact.py` removes personal
data. Then upload the pages, review and approve them, and save the export as `label.json`.
`real_set.py` then registers them. Their page hashes go to `real_hashes.txt`.
`check_leakage.py` fails CI if any training manifest contains one of those hashes.

## Pipeline under test

`run.py` calls the production `run_pipeline`, so it tests what users get: the same prompt, schema,
QR decoding, validators, single repair attempt and confidence. Synthetic documents are validated
against their generation date (2026-10-01), so the "invoice date in the future" check behaves the
same on every run. Real invoices are validated against today's date.

A document that errors (timeout, API failure) is scored as an empty prediction. Failures lower the
numbers; they are never dropped.

## Metrics

All comparisons happen after normalisation: dates to ISO, amounts to 2 decimal places, GSTIN and
IRN upper-cased, place of supply reduced to its state code, and text compared case-, space- and
punctuation-insensitively. Formatting alone is never counted as an error. A zero tax or discount
equals an empty one.

- **Field F1:** micro F1 over the 21 header fields. An empty gold value predicted as empty is
  correct and counts toward neither precision nor recall. A wrong value is both a false positive
  and a false negative.
- **Line-item F1:** predicted rows are matched to gold rows with the Hungarian algorithm. The cost
  combines description similarity and taxable-value agreement. Pairs with nothing in common
  (cost > 0.75) stay unmatched. Micro F1 runs over 12 fields per matched row. Missing and extra
  rows count against it.
- **Document exact match:** all nine critical fields are exactly right: both GSTINs, invoice
  number, date, taxable total, the three tax totals and the grand total. This is the number that
  says "no human needed".
- **Valid first pass / after repair:** share of documents where every deterministic check (GSTIN
  checksum, tax logic, arithmetic within ₹1, QR cross-check) passes. The repair rate shows how
  often the repair loop runs.
- **Cost per 1,000 documents:** from token usage reported by the API × the official price per
  token in `backend/app/pricing.py`, including prompt-cache reads and writes. Each price there
  cites its source page and the date it was read. Models without a recorded price show "n/a"
  rather than a guess. The self-hosted model is priced by GPU time:
  `serving/bench.py` measures throughput at concurrency 1, 4 and 16, and cost = GPU $/hour ÷
  documents per hour. In a `run.py` run the per-request figure is only an upper bound, because it
  bills each request's wall time as if the GPU served nothing else.
- **Latency p50/p95:** model time per document: the extraction call plus the repair call when
  there is one. Local rendering, QR decoding and validation are not included. The self-hosted
  model's cold start is reported separately.

## Running it

```bash
cd evals
uv run python run.py --backend anthropic_vlm --n 150 --estimate   # free: prints a cost range
uv run python run.py --backend anthropic_vlm --n 150              # paid: asks before it starts
uv run python report.py runs/<run> [runs/<run> ...] --label anthropic_vlm="Claude Sonnet 5.5"
```

The estimate counts image tokens from the real page sizes and assumes a repair rate
(`--repair-rate`, default 0.25). The real rate is in the run's summary. Runs write to `runs/<name>/`
(`predictions.jsonl` with every prediction, plus `summary.json`). That folder is not committed;
the report is.

CI runs `run.py --backend recorded` on 50 simulated responses (`fixtures/smoke.jsonl`). It tests the
scoring and repair code, not any model, and its numbers are never published.

## OCR engine choice

`ocr_pilot.py` compared RapidOCR and Tesseract on 50 synthetic documents, using the share of key
label values that appear verbatim in the OCR text. The result is `results/ocr_pilot.json`.
RapidOCR recovered 99.2% at 2.18 s per page on this machine's CPU. Tesseract recovered 83.3% at
0.79 s per page. The OCR + LLM backend uses RapidOCR.

## Limits

- Synthetic invoices are approximations. The real set, not the synthetic one, decides whether a
  backend is good enough.
- One run per backend. Generation is not perfectly deterministic, so differences of a point or two
  between backends are within noise.
- Credit notes, export invoices and reverse-charge invoices are not in the synthetic data.
