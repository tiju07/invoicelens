/**
 * Turns the recorded pipeline runs into the API's response shapes. Shared by the static backend
 * (`lib/api/static.ts`) and the landing page walkthrough, so both show the same data.
 *
 * Values from the fixture are real pipeline output on synthetic invoices. Timestamps are
 * simulated (the export does not record wall-clock times).
 */
import raw from "@/fixtures/pipeline-runs.json";
import type { PipelineFixture, PipelineRun } from "@/fixtures/schema";
import type {
  Check,
  DocumentDetail,
  DocumentSummary,
  ExtractionOut,
  Sample,
} from "@/lib/api/types";

// The JSON is checked against `fixtureSchema` by tests/unit/fixtures.test.ts.
export const fixture = raw as unknown as PipelineFixture;
export const runs: PipelineRun[] = fixture.runs;

/** Simulated "now" for the demo workspace: the day the fixtures were exported, 10:30 IST. */
const BASE = Date.parse(`${fixture.today}T10:30:00+05:30`);
const minutesAgo = (m: number) => new Date(BASE - m * 60_000).toISOString();

export const pageUrl = (sampleId: string, n: number) => `/demo/pages/${sampleId}-p${n}.webp`;
export const thumbUrl = (sampleId: string) => `/demo/thumbs/${sampleId}.jpg`;

/** One upload the real worker rejects, with the message it really sends. Synthetic file name. */
export const FAILED_DOCUMENT = {
  id: "5b0f3c64-1d7e-5f8a-9c2b-7e41d0a6f913",
  filename: "IMG_20261031_184212.jpg",
  message: "The image could not be decoded.",
};

export function errorCount(checks: Check[]): number {
  return checks.filter((c) => !c.ok && c.severity === "error").length;
}

export function extractionOf(run: PipelineRun, createdAt: string): ExtractionOut {
  const x = run.extraction;
  return {
    id: `${run.document_id.slice(0, -4)}e001`,
    backend: x.backend,
    model_version: x.model_version,
    output: x.output,
    field_meta: x.field_meta,
    checks: x.checks,
    qr_found: x.qr_found,
    first_pass_errors: x.first_pass_errors,
    uncertain_fields: x.uncertain_fields,
    disagreements: x.disagreements,
    notes: x.notes,
    repaired: x.repaired,
    confidence: x.confidence,
    input_tokens: null,
    output_tokens: null,
    // The offline backend has no cost or latency worth showing; leave them out.
    cost_usd: null,
    latency_ms: null,
    created_at: createdAt,
  };
}

/** Every recorded run as a document, newest first, plus the failed upload at the end. */
export function initialDocuments(): DocumentDetail[] {
  const docs: DocumentDetail[] = runs.map((run, i) => {
    const createdAt = minutesAgo(9 + (runs.length - 1 - i) * 13);
    const extraction = extractionOf(run, createdAt);
    const out = run.extraction.output;
    return {
      id: run.document_id,
      filename: run.filename,
      source: "demo_sample",
      status: run.status,
      pages: run.pages.length,
      created_at: createdAt,
      expires_at: null,
      backend: extraction.backend,
      confidence: extraction.confidence,
      cost_usd: null,
      error_count: errorCount(extraction.checks),
      grand_total: out.grand_total,
      invoice_date: out.invoice_date,
      invoice_number: out.invoice_number,
      supplier_name: out.supplier.name,
      page_list: run.pages,
      extraction,
      review: null,
    };
  });
  docs.reverse();
  docs.push({
    id: FAILED_DOCUMENT.id,
    filename: FAILED_DOCUMENT.filename,
    source: "upload",
    status: "failed",
    pages: 0,
    created_at: minutesAgo(190),
    expires_at: null,
    backend: null,
    confidence: null,
    cost_usd: null,
    error_count: null,
    grand_total: null,
    invoice_date: null,
    invoice_number: null,
    supplier_name: null,
    page_list: [],
    extraction: null,
    review: null,
  });
  return docs;
}

export function summaryOf(d: DocumentDetail): DocumentSummary {
  return {
    id: d.id,
    filename: d.filename,
    source: d.source,
    status: d.status,
    pages: d.pages,
    created_at: d.created_at,
    expires_at: d.expires_at,
    backend: d.backend,
    confidence: d.confidence,
    cost_usd: d.cost_usd,
    error_count: d.error_count,
    grand_total: d.grand_total,
    invoice_date: d.invoice_date,
    invoice_number: d.invoice_number,
    supplier_name: d.supplier_name,
  };
}

export const samples: Sample[] = runs.map((r) => ({
  id: r.sample_id,
  title: r.title,
  description: r.description,
  template: r.template,
  pages: r.pages.length,
}));

export const runBySample = new Map(runs.map((r) => [r.sample_id, r]));
export const runByDocument = new Map(runs.map((r) => [r.document_id, r]));
