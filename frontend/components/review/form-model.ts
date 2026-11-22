import { z } from "zod";

import type { DraftInvoice, GSTInvoiceIn } from "@/lib/api/types";

// No JIT: zod otherwise probes `new Function`, which the Content-Security-Policy (no
// 'unsafe-eval') blocks and browsers report as a CSP violation.
z.config({ jitless: true });

/** The review form edits every value as text; conversion to the API schema happens on save. */
export type FormParty = { name: string; gstin: string; address: string; state_code: string };
export type FormLine = {
  description: string;
  hsn_sac: string;
  quantity: string;
  unit: string;
  rate: string;
  discount: string;
  taxable_value: string;
  gst_rate: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
};
export type FormInvoice = {
  supplier: FormParty;
  buyer: FormParty;
  invoice_number: string;
  invoice_date: string;
  place_of_supply: string;
  reverse_charge: boolean;
  irn: string;
  line_items: FormLine[];
  total_taxable: string;
  total_cgst: string;
  total_sgst: string;
  total_igst: string;
  total_cess: string;
  round_off: string;
  grand_total: string;
  amount_in_words: string;
};

type Loose = Record<string, unknown>;
const s = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

function party(p: Loose | null | undefined): FormParty {
  return {
    name: s(p?.name),
    gstin: s(p?.gstin),
    address: s(p?.address),
    state_code: s(p?.state_code),
  };
}

export const EMPTY_LINE: FormLine = {
  description: "",
  hsn_sac: "",
  quantity: "",
  unit: "",
  rate: "",
  discount: "",
  taxable_value: "",
  gst_rate: "",
  cgst: "",
  sgst: "",
  igst: "",
  cess: "",
};

/** Draft (from a model) or a corrected invoice (from a review) -> form values. */
export function toForm(src: DraftInvoice | GSTInvoiceIn | Loose): FormInvoice {
  const d = src as Loose;
  const lines = (d.line_items as Loose[] | undefined) ?? [];
  return {
    supplier: party(d.supplier as Loose),
    buyer: party(d.buyer as Loose),
    invoice_number: s(d.invoice_number),
    invoice_date: s(d.invoice_date),
    place_of_supply: s(d.place_of_supply),
    reverse_charge: Boolean(d.reverse_charge),
    irn: s(d.irn),
    line_items: lines.map((li) => ({
      ...EMPTY_LINE,
      ...Object.fromEntries(Object.keys(EMPTY_LINE).map((k) => [k, s(li[k])])),
    })) as FormLine[],
    total_taxable: s(d.total_taxable),
    total_cgst: s(d.total_cgst),
    total_sgst: s(d.total_sgst),
    total_igst: s(d.total_igst),
    total_cess: s(d.total_cess),
    round_off: s(d.round_off),
    grand_total: s(d.grand_total),
    amount_in_words: s(d.amount_in_words),
  };
}

const NUMBER = /^-?\d+(\.\d+)?$/;
const clean = (v: string) => v.replace(/[,₹\s]/g, "");
const req = (label: string) => z.string().trim().min(1, `${label} is required.`);
const num = (label: string, required = false) =>
  z
    .string()
    .refine(
      (v) => (clean(v) === "" ? !required : NUMBER.test(clean(v))),
      required ? `${label} must be a number.` : `${label} must be a number or blank.`,
    );

/** Shape rules only (required, numeric, date format). GST rules come from the validation mirror. */
export const formSchema = z.object({
  supplier: z.object({
    name: req("Supplier name"),
    gstin: z.string(),
    address: z.string(),
    state_code: z.string(),
  }),
  buyer: z.object({
    name: req("Buyer name"),
    gstin: z.string(),
    address: z.string(),
    state_code: z.string(),
  }),
  invoice_number: req("Invoice number"),
  invoice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a full date."),
  place_of_supply: z.string(),
  reverse_charge: z.boolean(),
  irn: z.string(),
  line_items: z
    .array(
      z.object({
        description: req("Description"),
        hsn_sac: z.string(),
        quantity: num("Quantity"),
        unit: z.string(),
        rate: num("Rate"),
        discount: num("Discount"),
        taxable_value: num("Taxable value", true),
        gst_rate: num("GST rate"),
        cgst: num("CGST"),
        sgst: num("SGST"),
        igst: num("IGST"),
        cess: num("Cess"),
      }),
    )
    .min(1, "Add at least one line item."),
  total_taxable: num("Total taxable value", true),
  total_cgst: num("Total CGST", true),
  total_sgst: num("Total SGST", true),
  total_igst: num("Total IGST", true),
  total_cess: num("Total cess"),
  round_off: num("Round-off"),
  grand_total: num("Grand total", true),
  amount_in_words: z.string(),
});

const opt = (v: string): string | null => (clean(v) === "" ? null : clean(v));
const zero = (v: string): string => (clean(v) === "" ? "0" : clean(v));
const text = (v: string): string | null => (v.trim() === "" ? null : v.trim());

export function toApi(f: FormInvoice): GSTInvoiceIn {
  const p = (x: FormParty) => ({
    name: x.name.trim(),
    gstin: text(x.gstin)?.toUpperCase() ?? null,
    address: text(x.address),
    state_code: text(x.state_code),
  });
  return {
    supplier: p(f.supplier),
    buyer: p(f.buyer),
    invoice_number: f.invoice_number.trim(),
    invoice_date: f.invoice_date,
    place_of_supply: text(f.place_of_supply),
    reverse_charge: f.reverse_charge,
    irn: text(f.irn)?.toLowerCase() ?? null,
    line_items: f.line_items.map((li) => ({
      description: li.description.trim(),
      hsn_sac: text(li.hsn_sac),
      quantity: opt(li.quantity),
      unit: text(li.unit),
      rate: opt(li.rate),
      discount: opt(li.discount),
      taxable_value: zero(li.taxable_value),
      gst_rate: opt(li.gst_rate),
      cgst: zero(li.cgst),
      sgst: zero(li.sgst),
      igst: zero(li.igst),
      cess: zero(li.cess),
    })),
    total_taxable: zero(f.total_taxable),
    total_cgst: zero(f.total_cgst),
    total_sgst: zero(f.total_sgst),
    total_igst: zero(f.total_igst),
    total_cess: zero(f.total_cess),
    round_off: zero(f.round_off),
    grand_total: zero(f.grand_total),
    amount_in_words: text(f.amount_in_words),
  };
}

/** Flatten to dotted paths (supplier.gstin, line_items.0.cgst) for diffs and field metadata. */
export function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (Array.isArray(value)) {
    return Object.assign({}, ...value.map((v, i) => flatten(v, `${prefix}${i}.`)));
  }
  if (value && typeof value === "object") {
    return Object.assign(
      {},
      ...Object.entries(value).map(([k, v]) => flatten(v, `${prefix}${k}.`)),
    );
  }
  return {
    [prefix.replace(/\.$/, "")]: value === null || value === undefined ? "" : String(value),
  };
}

/** Numbers compare by value (12.5 == 12.50), text by trimmed, case-folded content. */
export function sameValue(a: string, b: string): boolean {
  const na = Number(clean(a));
  const nb = Number(clean(b));
  if (clean(a) !== "" && clean(b) !== "" && Number.isFinite(na) && Number.isFinite(nb))
    return na === nb;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
