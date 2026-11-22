"use client";

import { QrCode, ShieldCheck } from "lucide-react";

import { SeverityIcon, Tick } from "@/components/common/status";
import type { Check } from "@/lib/api/types";
import type { MirrorCheck } from "@/lib/validation-mirror";
import { cn } from "@/design-system";

import { focusField } from "./review-context";

type Props = {
  live: MirrorCheck[];
  serverChecks: Check[];
  qrFound: boolean;
  shapeErrors: string[];
  className?: string;
};

const NAMES: Record<string, string> = {
  "supplier.gstin": "Supplier GSTIN",
  "buyer.gstin": "Buyer GSTIN",
  "supplier.name": "Supplier name",
  "buyer.name": "Buyer name",
  invoice_number: "Invoice number",
  invoice_date: "Invoice date",
  place_of_supply: "Place of supply",
  reverse_charge: "Reverse charge",
  irn: "IRN",
  total_taxable: "Total taxable value",
  total_cgst: "Total CGST",
  total_sgst: "Total SGST",
  total_igst: "Total IGST",
  total_cess: "Total cess",
  round_off: "Round-off",
  grand_total: "Grand total",
  line_items: "Line items",
  taxable_value: "taxable value",
  hsn_sac: "HSN/SAC",
  gst_rate: "GST rate",
  cgst: "CGST",
  sgst: "SGST",
  igst: "IGST",
};

function label(field: string | null): string {
  if (!field) return "Invoice";
  const line = /^line_items\.(\d+)\.(\w+)$/.exec(field);
  if (line) return `Line ${Number(line[1]) + 1}, ${NAMES[line[2] ?? ""] ?? line[2]}`;
  return NAMES[field] ?? field.replace(/[._]/g, " ");
}

export function QrStatus({ serverChecks, qrFound }: { serverChecks: Check[]; qrFound: boolean }) {
  const qr = serverChecks.filter((c) => c.code.startsWith("qr."));
  const mismatches = qr.filter((c) => !c.ok && c.severity === "error");
  if (!qrFound) {
    return (
      <p className="text-fg-muted flex items-center gap-2 text-sm">
        <QrCode aria-hidden className="size-4" /> No signed e-invoice QR on this document
      </p>
    );
  }
  return mismatches.length === 0 ? (
    <p className="text-success flex items-center gap-2 text-sm font-medium">
      <ShieldCheck aria-hidden className="size-4" /> Signed e-invoice QR matches the extracted
      fields
    </p>
  ) : (
    <p className="text-danger flex items-center gap-2 text-sm font-medium">
      <SeverityIcon severity="error" /> The signed QR disagrees on {mismatches.length} field
      {mismatches.length === 1 ? "" : "s"}
    </p>
  );
}

export function ChecksPanel({ live, serverChecks, qrFound, shapeErrors, className }: Props) {
  // QR comparisons need the page image, so they come from the server's report only.
  const qrFailures = serverChecks.filter((c) => c.code.startsWith("qr.") && !c.ok);
  const all = [
    ...shapeErrors.map((m) => ({
      code: `shape-${m}`,
      field: null as string | null,
      severity: "error" as const,
      message: m,
    })),
    ...live,
    ...qrFailures.map((c) => ({
      code: c.code,
      field: c.field ?? null,
      severity: c.severity ?? "error",
      message: c.message,
    })),
  ];
  const errors = all.filter((c) => c.severity === "error");
  const warnings = all.filter((c) => c.severity === "warning");
  const passed = serverChecks.filter((c) => c.ok).length;

  return (
    <section aria-labelledby="checks-title" className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="checks-title" className="text-fg text-sm font-medium">
          Checks
        </h2>
        <p aria-live="polite" className="text-[13px]">
          {errors.length === 0 ? (
            <span className="text-success inline-flex items-center gap-1.5 font-medium">
              <Tick className="size-4" title="" /> No problems
              {warnings.length ? `, ${warnings.length} to note` : ""}
            </span>
          ) : (
            <span className="text-danger font-medium">
              {errors.length} problem{errors.length === 1 ? "" : "s"}
              {warnings.length ? `, ${warnings.length} to note` : ""}
            </span>
          )}
          <span className="text-fg-muted"> · {passed} passed on extraction</span>
        </p>
      </div>
      <QrStatus serverChecks={serverChecks} qrFound={qrFound} />
      {all.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {[...errors, ...warnings].map((c, i) => (
            <li key={`${c.code}-${c.field}-${i}`}>
              <button
                type="button"
                disabled={!c.field}
                onClick={() => c.field && focusField(c.field)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-md border p-2.5 text-left text-[13px] transition-colors",
                  c.severity === "error"
                    ? "bg-danger-soft border-danger/30"
                    : "bg-warning-soft border-warning/30",
                  c.field && "hover:border-line-strong cursor-pointer",
                )}
              >
                <SeverityIcon severity={c.severity} className="mt-0.5" />
                <span className="min-w-0">
                  <span className="text-fg block font-medium">{label(c.field)}</span>
                  <span className="text-fg-2 block">{c.message}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
