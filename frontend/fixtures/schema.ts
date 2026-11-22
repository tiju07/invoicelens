/**
 * Schema for `pipeline-runs.json`, written by `backend/scripts/export_static_fixtures.py` from the
 * real pipeline run offline over the bundled synthetic samples. A unit test parses the file with
 * this schema, so a malformed or hand-edited fixture fails CI.
 */
import { z } from "zod";

const decimal = z.string().regex(/^-?\d+(\.\d+)?$/, "a decimal string");
const optDecimal = decimal.nullable();
const optText = z.string().nullable();

const party = z.object({
  name: optText,
  gstin: optText,
  address: optText,
  state_code: optText,
});

const lineItem = z.object({
  description: optText,
  hsn_sac: optText,
  quantity: optDecimal,
  unit: optText,
  rate: optDecimal,
  discount: optDecimal,
  taxable_value: optDecimal,
  gst_rate: optDecimal,
  cgst: optDecimal,
  sgst: optDecimal,
  igst: optDecimal,
  cess: optDecimal,
});

const invoice = z.object({
  supplier: party,
  buyer: party,
  invoice_number: optText,
  invoice_date: z.iso.date().nullable(),
  place_of_supply: optText,
  reverse_charge: z.boolean().nullable(),
  irn: optText,
  line_items: z.array(lineItem),
  total_taxable: optDecimal,
  total_cgst: optDecimal,
  total_sgst: optDecimal,
  total_igst: optDecimal,
  total_cess: optDecimal,
  round_off: optDecimal,
  grand_total: optDecimal,
  amount_in_words: optText,
});

const check = z.object({
  code: z.string().min(1),
  ok: z.boolean(),
  severity: z.enum(["error", "warning"]),
  field: z.string().nullable(),
  message: z.string().min(1),
});

const event = z.object({
  event: z.enum(["stage", "extracted", "validated", "repaired", "routed", "error"]),
  data: z.record(z.string(), z.unknown()),
});

export const runSchema = z.object({
  sample_id: z.string().regex(/^sample-\d{2}$/),
  document_id: z.uuid(),
  title: z.string().min(1),
  description: z.string().min(1),
  template: z.string().min(1),
  filename: z.string().min(1),
  pages: z
    .array(
      z.object({
        page_no: z.number().int().positive(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        kind: z.enum(["invoice", "continuation", "other"]),
      }),
    )
    .min(1),
  status: z.enum(["approved", "needs_review"]),
  events: z.array(event).min(2),
  extraction: z.object({
    backend: z.literal("fake"),
    model_version: z.string(),
    output: invoice,
    field_meta: z.record(
      z.string(),
      z.object({
        confidence: z.number().min(0).max(1).nullable(),
        source: z.enum(["model", "repair", "human"]),
        bbox: z.array(z.number()).nullable(),
        page: z.number().int().nullable(),
      }),
    ),
    checks: z.array(check).min(1),
    qr_found: z.boolean(),
    first_pass_errors: z.number().int().min(0),
    first_pass_failed: z.array(check),
    uncertain_fields: z.array(z.string()),
    disagreements: z.array(z.string()),
    notes: z.array(z.string()),
    repaired: z.boolean(),
    confidence: z.number().min(0).max(1),
    cost_usd: decimal,
    latency_ms: z.number(),
    input_tokens: z.number(),
    output_tokens: z.number(),
  }),
});

export const fixtureSchema = z.object({
  source: z.literal("backend/scripts/export_static_fixtures.py"),
  backend: z.string(),
  today: z.iso.date(),
  runs: z.array(runSchema).min(1),
});

export type PipelineRun = z.infer<typeof runSchema>;
export type PipelineFixture = z.infer<typeof fixtureSchema>;
