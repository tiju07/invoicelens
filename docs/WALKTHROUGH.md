# Walkthrough storyboard

The landing page walkthrough plays seven scenes, 52 seconds in total, then loops. Every scene is a
pure function of `t` (milliseconds since the scene started). The window is 1120 x 680 on desktop
and 420 x 700 in the compact (phone) layout. Cursor coordinates are design pixels inside the
window's content area (below the 40 px browser bar). They were checked against screenshots of each
scene (see `docs/CHECKPOINTS.md`).

All data comes from `fixtures/pipeline-runs.json`, which is the real pipeline's output on the
bundled synthetic samples with the offline demo backend. Company names, GSTINs and amounts are
synthetic.

Scenes reuse the real screen pieces: `StatusBadge`, `Confidence`, `CheckRow`, `StageRow`,
`DemoField` (the review field's look), the app navigation and the page viewer frame.

## Scene 1. The workspace (6.5 s)

- Caption: "Invoices arrive as PDFs, scans and phone photos. Clean ones are approved on their own; the rest wait for a person."
- Fixtures: all 13 documents (12 samples plus one failed upload), queue counts (9 approved, 3 need review, 1 failed).
- 0.0 s: Documents screen, table already filled. Status pills, totals, backend column.
- 0.4 to 1.6 s: count tiles count up (Approved 9, Need review 3, Failed 1).
- 2.0 s: cursor enters from the right, moves over the "Needs review" rows (Ring on the three rows at 2.6 s).
- 4.6 s: cursor moves to "Upload" in the sidebar, click at 5.6 s.
- Compact: the table becomes cards; the cursor ends on the "Upload" tab in the bottom bar.

## Scene 2. Process a sample (8 s)

- Caption: "Pick a sample and watch it go through the pipeline: render, read, check, repair once, route."
- Fixtures: sample 03 ("Office scan: Akshar Agro Products LLP", signed e-invoice QR), its recorded events.
- 0.0 s: Upload screen, sample cards (01, 03, 04 visible).
- 0.6 to 1.4 s: cursor moves to "Process this sample" on sample 03, click at 1.5 s.
- 1.9 s onward: stage rows appear 0.6 s apart: Rendering pages, Reading the invoice, Read the invoice and found a signed e-invoice QR, Checked: 2 problems found (warning tone), Asking the model to fix 2 problems, Fixed the flagged values, Approved automatically.
- 6.1 s: status pill "Approved". 1.9 s of hold.
- Compact: one sample card, full width; stages below it.

## Scene 3. What the validators caught (7 s)

- Caption: "The model misread the grand total. The arithmetic check and the signed e-invoice QR both disagreed, so the model got one more look."
- Fixtures: sample 03 `first_pass_failed` and final `checks`.
- 0.0 s: Checks panel for sample 03, first pass: two errors ("Grand total is 450427.08 but taxable + taxes + cess + round-off = 450472.08." and "Grand total is 450427.08 but the signed QR says 450472.08."), plus passing checks: supplier and buyer GSTIN checksums, state codes, intra-state tax split.
- 0.4 s: Ring on the two errors.
- 3.2 s: label switches to "After repair"; the two errors fade out and "Grand total matches the e-invoice QR" appears with a tick.
- 4.6 s: confidence counts up to 99%. Hold 2.4 s.
- Compact: the same list, one column.

## Scene 4. A mismatch only a person can settle (7 s)

- Caption: "On this intra-state invoice SGST does not equal CGST. The repair pass did not fix it, so it goes to the review queue instead of the books."
- Fixtures: sample 07 ("Clean PDF: Deccan Enterprises"), three failed checks, status "Needs review", confidence 0%.
- 0.0 s: Review screen: page image on the left, checks and totals on the right.
- 0.5 s: the three errors appear one by one (0.3 s apart).
- 1.8 s: Ring on the "Total SGST" field (red border, value 173882.92).
- 3.0 s: cursor moves from the checks list to the first error row ("Total SGST"), click at 4.4 s; the field gets focus.
- Hold to 7 s.
- Compact: tabs "Invoice / Fields / Checks"; the Checks tab is shown, then Fields.

## Scene 5. Correct and approve (8.5 s)

- Caption: "The reviewer types the value from the page. The same GST rules run in the browser as they type, and every check passes before approval."
- Fixtures: sample 07, correct SGST 173864.92 from the sample's label.
- 0.0 s: field "Total SGST" focused with the misread value.
- 0.3 to 1.9 s: value retyped as 173864.92 (Typing, 9 characters).
- 2.3 s: the three errors fade out one by one; summary changes to "No problems".
- 3.6 s: field note "Edited (was 173882.92)".
- 4.4 s: cursor moves to "Approve", click at 5.4 s.
- 5.8 s: toast "Approved. 1 field corrected." and status "Approved". Hold 2.7 s.
- Compact: the same, with the sticky action bar at the bottom.

## Scene 6. Edge case: a document it does not recognise (7 s)

- Caption: "This photocopy came back with no line items. Nothing is guessed: it is routed to review with an empty form, ready to fill in by hand."
- Fixtures: sample 05 ("Photocopy: Deccan Steels Pvt. Ltd."), check `schema.missing` "No line items were extracted.", confidence 0%.
- 0.0 s: Review screen for sample 05, empty fields with placeholders.
- 0.6 s: error row "Invoice: No line items were extracted." with a Ring.
- 2.4 s: status pill "Needs review" pulses once; confidence shows 0%.
- 3.6 s: cursor rests on "Add line". Hold.
- Compact: the Checks tab.

## Scene 7. Export validated JSON (8 s)

- Caption: "Approved invoices export as schema-locked JSON or one CSV row per line item, ready for an accounting system."
- Fixtures: the approved documents, the first one's corrected output.
- 0.0 s: Documents screen filtered to "Approved".
- 0.6 s: cursor to "Export approved", click at 1.4 s; menu opens at 1.6 s.
- 2.2 s: cursor to "JSON, schema-locked", click at 2.8 s.
- 3.2 s onward: a JSON preview panel streams the invoice (`supplier`, `buyer`, `invoice_number`, totals).
- 6.0 s: "Downloaded invoicelens-approved.json". Hold 2 s.
- Compact: the panel takes the full width.

Total: 6.5 + 8 + 7 + 7 + 8.5 + 7 + 8 = 52 s.

## Safeguards and edge cases shown

- Safeguard: arithmetic and the signed e-invoice QR catch a misread total (scene 3).
- Safeguard: a tax mismatch blocks auto-approval and goes to a person (scenes 4 and 5).
- Edge case: an unrecognised document is routed to review with an empty extraction (scene 6).

## Reduced motion

`Walkthrough` shows each scene at `t = duration` (the final state) and offers previous and next.
Every scene's final state is meaningful on its own: approved status, the after-repair checks, the
three errors, all checks passing, the empty form with its error, the JSON preview.

## Changes made while building (resumed run)

Built in `frontend/components/walkthrough/scenes.tsx`; frames checked in screenshots at 30, 65 and
97 percent of every scene, desktop and phone, light and dark.

- Scene 3: confidence shows "–" until the repair pass is scored (it is not 0 before scoring).
  Error rows are taller so the full check messages fit.
- Scenes 4 and 5: the totals block shows CGST, SGST and the grand total in one row (desktop) or
  stacked (phone) instead of a 2 x 2 grid, so the three full error messages fit above it. Cursor
  targets were recomputed from the new layout.
- Scenes 6 and 7: the review queue badge shows 2, one fewer after the approval in scene 5.
- Scene 7 (phone): the export menu is opened from an "Export" button in the page header.
