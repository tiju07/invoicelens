# InvoiceLens synthetic GST invoices: dataset card

**Synthetic data.** Every company, person, address, GSTIN, IRN and amount is generated. GSTINs are checksum-valid but random, and e-invoice QR codes are signed with a public test key by a fake IRP (`iss` says so). Do not publish bulk GSTIN lists from this data.

Generated with base seed `20261020`. Rebuild with the same command to get identical labels and HTML.

## Splits

| Split | Documents | Templates |
|---|---:|---|
| train | 2000 | 20 seen |
| val | 200 | 20 seen |
| test_seen | 200 | 20 seen |
| test_unseen | 300 | 5 held-out (unseen) |

## Composition (all splits)

- Augmentation profile: clean: 817, low_light: 205, phone: 563, photocopy: 328, scan: 510, stained: 277
- Intra-state: False: 1207, True: 1493
- Has e-invoice QR: False: 2067, True: 633
- B2C (no buyer GSTIN): False: 2328, True: 372
- GST regime: gst2.0: 331, pre-gst2.0: 2369
- Pages: 1: 2606, 2: 94
- Line items: min 1, max 48

## How labels are made

The `GSTInvoice` JSON in `manifest.jsonl` (`label`) is the exact data the template rendered, so labels are correct by construction. Each document also passed every deterministic GST validator, and its PDF text contained the GSTINs, invoice number, taxable total and grand total.

## Files

- `manifest.jsonl`: one record per document (`images` = model input after augmentation, `clean_images` = un-augmented renders, `image_sha256` for leakage checks).
- `<split>/<id>.pdf`, `<split>/<id>_p<n>.jpg` (300 dpi), `<split>/<id>_p<n>.<profile>.jpg`.

## Known gaps

- No handwritten-only bills, credit notes, export invoices or reverse-charge invoices.
- Fonts and layouts are synthetic approximations of real Indian invoices.
- GST rates are approximate per item and period (see `synth/catalog.py`); not tax advice.
