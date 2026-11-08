# Can a 2B open model read Indian GST invoices as well as a frontier API?

*Draft. The results section stays empty until the benchmark runs exist. Every `[pending: …]` names
the command that produces the missing number. Nothing here is estimated.*

## The problem

An Indian GST invoice carries everything an accountant needs to claim input tax credit:

- two 15-character GSTINs, each with a checksum
- a place of supply that decides between CGST + SGST or IGST
- per-line HSN codes, rates and taxes, and totals that must reconcile to the rupee
- on larger invoices, a signed e-invoice QR code from the government portal

The invoices arrive as Tally printouts, thermal receipts, hand-filled bill books, phone photos
and photocopies of photocopies.

v1 of this project sent PDF text to Azure OpenAI and parsed the reply with `eval()`. It worked
on clean digital PDFs and failed silently on everything else.

## What v2 does differently

**The model is not trusted.** Every extraction passes through deterministic checks:

- GSTIN checksums and state codes
- tax logic: intra-state means CGST = SGST and no IGST
- arithmetic within ₹1
- HSN formats and date sanity
- a cross-check against the e-invoice QR when there is one

The QR payload is strong evidence for the GSTINs, invoice number, date and grand total. Its
signature is not verified yet, so it is a cross-check, not proof. When a check
fails, the model gets one repair attempt with the specific errors listed. The repair is kept only
if it reduces the error count. What still fails goes to a human, with the failing fields marked.

**The output is schema-locked.** All backends return the same Pydantic `Extraction` type: Claude
through structured outputs, Azure OpenAI and vLLM through JSON-schema response formats. The
fine-tuned model uses guided decoding, so its output always parses.

**Backends are interchangeable.** Four backends sit behind one interface:

- a frontier VLM (Claude Sonnet 5.5 or Azure OpenAI)
- OCR (RapidOCR) followed by a small LLM (Claude Haiku 5.5)
- a LoRA-fine-tuned Qwen3.5-2B on a scale-to-zero GPU
- a deterministic fake for tests and the demo

## The data

No public dataset of labelled Indian GST invoices exists, and real invoices contain personal
data. So the training data is synthetic: 25 HTML templates, modelled on common Indian invoice
styles, filled with generated companies, items and amounts. Rates follow the GST schedule before
and after the September 2025 rate changes. Each invoice is rendered to PDF at 300 dpi, then
degraded with one of six profiles: scan, photocopy, phone photo, stain, low light, or none.

- 2,000 training, 200 validation and 200 test invoices come from 20 templates.
- 300 test invoices come from 5 templates no model ever sees in training. This split exists to
  catch a fine-tuned model that has memorised layouts rather than learned to read.
- Labels are correct by construction: the label is the data that rendered the page, and every
  document passes all the validators before it is kept.

The real test set is a separate, smaller set of real invoices. They are redacted by
`scripts/redact.py`, labelled by a person in the review UI, and hashed. CI fails if any of them
ever appears in a training manifest.

## Choosing the OCR engine

The OCR + LLM backend can only extract what the OCR reads. On 50 synthetic invoices, the test
was the share of key values (GSTINs, invoice numbers, HSN codes, amounts) that appear verbatim in
the OCR output:

- RapidOCR found 99.2%, at 2.18 s per page on the development machine's CPU.
- Tesseract found 83.3%, at 0.79 s per page. It fell to 72% on phone photos and 70% on
  low-light scans.

RapidOCR is slower, but the extra 1.4 s per page buys 16 points of recall.

## Results

[pending: `cd evals && uv run python run.py --backend <each> --n 150`, then `report.py`. The
numbers land in EVALS.md and this section is written from them.]

Questions this section will answer, with the numbers that answer them:

1. **Accuracy.** Field F1, line-item F1 and document exact match for each backend, on seen
   templates, unseen templates and real invoices.
2. **Generalisation.** How much does the fine-tuned model lose on unseen templates compared with
   the frontier model?
3. **Validators.** How many errors do they catch? Compare first-pass validity with validity after
   repair, per backend.
4. **Cost and latency.** Cost per 1,000 documents and p50/p95 latency. The self-hosted cost comes
   from measured GPU throughput, including the cold start a scale-to-zero endpoint pays.
5. **Training cost.** What did fine-tuning cost? [pending: `make train-calibrate`, then
   `make train`; the actual GPU minutes × the list price.]

## What did not work

[pending: written from the runs. Candidates to check against the data: thermal receipts, dense
distributor invoices, hand-filled bill books, and day/month ambiguity in dates.]

## Try it

The demo runs the full pipeline with the deterministic backend, so it costs nothing. Code, data
generator, training scripts and the benchmark are on GitHub:
[tiju07/Invoice-Extraction-Bot](https://github.com/tiju07/Invoice-Extraction-Bot).
