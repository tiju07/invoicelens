/**
 * Client-side mirror of the backend validators, for instant feedback while a reviewer edits.
 * The server stays the source of truth: it re-validates on save, and a Vitest parity test runs
 * this mirror against cases generated from the backend (tests/fixtures/validation-cases.json).
 * Check codes, fields and severities match app/validators exactly.
 */
import stateCodes from "./generated/state-codes.json";

export type Severity = "error" | "warning";
export type MirrorCheck = {
  code: string;
  field: string | null;
  severity: Severity;
  message: string;
};

type Num = string | number | null | undefined;
export type PartyLike = { name?: string | null; gstin?: string | null; state_code?: string | null };
export type LineLike = {
  description?: string | null;
  hsn_sac?: string | null;
  quantity?: Num;
  rate?: Num;
  discount?: Num;
  taxable_value?: Num;
  gst_rate?: Num;
  cgst?: Num;
  sgst?: Num;
  igst?: Num;
  cess?: Num;
};
export type InvoiceLike = {
  supplier: PartyLike;
  buyer: PartyLike;
  invoice_date?: string | null;
  place_of_supply?: string | null;
  reverse_charge?: boolean | null;
  irn?: string | null;
  line_items: LineLike[];
  total_taxable?: Num;
  total_cgst?: Num;
  total_sgst?: Num;
  total_igst?: Num;
  total_cess?: Num;
  round_off?: Num;
  grand_total?: Num;
};

const CODES: Record<string, string> = stateCodes.codes;
const GSTIN_STATE = new Set(Object.keys(CODES).filter((c) => c !== "96"));
const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const TOL = 1; // ±₹1 rounding, as on the server
const GST_LAUNCH = "2017-07-01";

const n = (v: Num): number => {
  if (v === null || v === undefined || v === "") return 0;
  const x = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
};
const has = (v: Num): boolean => v !== null && v !== undefined && v !== "";
const close = (a: number, b: number) => Math.abs(a - b) <= TOL + 1e-9;
const fail = (
  code: string,
  field: string | null,
  message: string,
  severity: Severity = "error",
): MirrorCheck => ({
  code,
  field,
  severity,
  message,
});

export function gstinCheckChar(first14: string): string {
  let total = 0;
  for (let i = 0; i < first14.length; i++) {
    const p = CHARSET.indexOf(first14[i] ?? "0") * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(p / 36) + (p % 36);
  }
  return CHARSET[(36 - (total % 36)) % 36] ?? "0";
}

function gstin(value: string | null | undefined, field: string): MirrorCheck[] {
  if (!value) return [];
  const g = value.trim().toUpperCase();
  if (!GSTIN_RE.test(g)) {
    return [
      fail(
        "gstin.format",
        field,
        "Not a GSTIN: expected 15 characters (state code, PAN, entity, Z, check).",
      ),
    ];
  }
  const out: MirrorCheck[] = [];
  if (!GSTIN_STATE.has(g.slice(0, 2)))
    out.push(
      fail("gstin.state_code", field, `State code ${g.slice(0, 2)} is not a GST state code.`),
    );
  const expected = gstinCheckChar(g.slice(0, 14));
  if (expected !== g[14]) {
    out.push(
      fail(
        "gstin.checksum",
        field,
        `Check character should be ${expected}; a character was probably misread.`,
      ),
    );
  }
  return out;
}

export function stateCodeFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = /(?<!\d)(\d{1,2})(?!\d)/.exec(text);
  if (m?.[1]) {
    const code = m[1].padStart(2, "0");
    return code in CODES ? code : null;
  }
  const name = text.replace(/&/g, "AND").replace(/\s+/g, " ").trim().toUpperCase();
  const aliases: Record<string, string> = {
    ORISSA: "21",
    PONDICHERRY: "34",
    "NCT OF DELHI": "07",
    "NEW DELHI": "07",
  };
  if (aliases[name]) return aliases[name];
  const hit = Object.entries(CODES).find(
    ([code, label]) => code !== "96" && code !== "99" && label.toUpperCase() === name,
  );
  return hit ? hit[0] : null;
}

function taxLogic(inv: InvoiceLike): MirrorCheck[] {
  if (inv.reverse_charge) {
    return [
      fail(
        "tax.reverse_charge",
        "reverse_charge",
        "Reverse charge: the buyer pays the tax, so CGST/SGST/IGST rules aren't enforced.",
        "warning",
      ),
    ];
  }
  const origin = inv.supplier.state_code || inv.supplier.gstin?.slice(0, 2) || null;
  const dest =
    stateCodeFromText(inv.place_of_supply) ||
    inv.buyer.state_code ||
    inv.buyer.gstin?.slice(0, 2) ||
    null;
  if (!origin || !dest) {
    return [
      fail(
        "tax.state_unknown",
        "place_of_supply",
        "Can't tell supplier state or place of supply.",
        "warning",
      ),
    ];
  }
  if (dest === "96")
    return [
      fail("tax.export", "place_of_supply", "Export supply: not checked automatically.", "warning"),
    ];
  const taxed = inv.line_items.some((li) => n(li.gst_rate) > 0) && n(inv.total_taxable) > 0;
  const out: MirrorCheck[] = [];
  if (origin === dest) {
    if (n(inv.total_igst) !== 0)
      out.push(
        fail(
          "tax.intra_igst",
          "total_igst",
          "IGST on an intra-state invoice: expected CGST + SGST.",
        ),
      );
    if (Math.abs(n(inv.total_cgst) - n(inv.total_sgst)) > TOL) {
      out.push(fail("tax.cgst_ne_sgst", "total_sgst", "CGST ≠ SGST for an intra-state invoice."));
    }
    if (taxed && n(inv.total_cgst) === 0 && n(inv.total_igst) === 0) {
      out.push(fail("tax.intra_missing", "total_cgst", "Taxable items but no CGST/SGST charged."));
    }
    return out;
  }
  if (n(inv.total_cgst) !== 0 || n(inv.total_sgst) !== 0) {
    out.push(
      fail("tax.inter_cgst", "total_cgst", "CGST/SGST on an inter-state supply: expected IGST."),
    );
  }
  if (taxed && n(inv.total_igst) === 0)
    out.push(fail("tax.inter_missing", "total_igst", "Inter-state supply with no IGST."));
  return out;
}

function lineChecks(i: number, li: LineLike): MirrorCheck[] {
  const p = `line_items.${i}`;
  const out: MirrorCheck[] = [];
  const taxable = n(li.taxable_value);
  if (has(li.quantity) && has(li.rate)) {
    const expected = n(li.quantity) * n(li.rate) - n(li.discount);
    if (!close(expected, taxable)) {
      out.push(
        fail(
          "arith.line_taxable",
          `${p}.taxable_value`,
          `Quantity × rate − discount = ${expected.toFixed(2)}.`,
        ),
      );
    }
  }
  if (!has(li.gst_rate)) return out;
  const tax = (taxable * n(li.gst_rate)) / 100;
  let pairs: [string, number, number][];
  if (n(li.igst)) pairs = [["igst", n(li.igst), tax]];
  else if (n(li.cgst) || n(li.sgst))
    pairs = [
      ["cgst", n(li.cgst), tax / 2],
      ["sgst", n(li.sgst), tax / 2],
    ];
  else if (tax > TOL)
    return [
      ...out,
      fail(
        "arith.line_tax_missing",
        `${p}.gst_rate`,
        `Taxed at ${n(li.gst_rate)}% but no tax shown.`,
      ),
    ];
  else return out;
  for (const [name, got, want] of pairs) {
    if (!close(got, want))
      out.push(
        fail(
          "arith.line_tax",
          `${p}.${name}`,
          `${name.toUpperCase()} should be ${want.toFixed(2)}.`,
        ),
      );
  }
  return out;
}

function arithmetic(inv: InvoiceLike): MirrorCheck[] {
  const out = inv.line_items.flatMap((li, i) => lineChecks(i, li));
  const sums: [keyof InvoiceLike, keyof LineLike][] = [
    ["total_taxable", "taxable_value"],
    ["total_cgst", "cgst"],
    ["total_sgst", "sgst"],
    ["total_igst", "igst"],
    ["total_cess", "cess"],
  ];
  for (const [total, attr] of sums) {
    const s = inv.line_items.reduce((acc, li) => acc + n(li[attr] as Num), 0);
    if (!close(s, n(inv[total] as Num)))
      out.push(fail("arith.sum", total, `Line items add up to ${s.toFixed(2)}.`));
  }
  const expected =
    n(inv.total_taxable) +
    n(inv.total_cgst) +
    n(inv.total_sgst) +
    n(inv.total_igst) +
    n(inv.total_cess) +
    n(inv.round_off);
  if (!close(expected, n(inv.grand_total))) {
    out.push(
      fail(
        "arith.grand_total",
        "grand_total",
        `Taxable + taxes + cess + round-off = ${expected.toFixed(2)}.`,
      ),
    );
  }
  if (Math.abs(n(inv.round_off)) > TOL)
    out.push(fail("arith.round_off", "round_off", "Round-off is more than ₹1.", "warning"));
  return out;
}

function hsn(i: number, code: string | null | undefined): MirrorCheck[] {
  const field = `line_items.${i}.hsn_sac`;
  if (!code) return [fail("hsn.missing", field, "No HSN/SAC code.", "warning")];
  const c = code.replace(/ /g, "");
  return /^\d+$/.test(c) && [4, 6, 8].includes(c.length)
    ? []
    : [fail("hsn.format", field, "HSN/SAC must be 4, 6 or 8 digits.")];
}

function dates(iso: string | null | undefined, todayIso: string): MirrorCheck[] {
  if (!iso) return [];
  if (iso > todayIso) return [fail("date.future", "invoice_date", "The date is in the future.")];
  if (iso < GST_LAUNCH)
    return [fail("date.pre_gst", "invoice_date", "The date is before GST began on 1 Jul 2017.")];
  return [];
}

/** Failed checks only (the UI shows problems; passing checks come from the server report). */
export function validateInvoice(inv: InvoiceLike, todayIso: string): MirrorCheck[] {
  return [
    ...gstin(inv.supplier.gstin, "supplier.gstin"),
    ...gstin(inv.buyer.gstin, "buyer.gstin"),
    ...dates(inv.invoice_date, todayIso),
    ...inv.line_items.flatMap((li, i) => hsn(i, li.hsn_sac)),
    ...taxLogic(inv),
    ...arithmetic(inv),
    ...(inv.irn && !/^[0-9a-f]{64}$/.test(inv.irn.trim().toLowerCase())
      ? [fail("irn.format", "irn", "An IRN is a 64-character hexadecimal hash.")]
      : []),
  ];
}

/** Today in India, as YYYY-MM-DD (GST dates are Indian calendar dates). */
export function todayInIndia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}
