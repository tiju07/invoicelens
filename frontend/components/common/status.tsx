import { CircleAlert, TriangleAlert } from "lucide-react";

import { Badge, StatusPill, cn } from "@/design-system";
import type { DocumentStatus } from "@/lib/api/types";

export const BACKEND_LABEL: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "Fine-tuned VLM",
  fake: "Offline demo",
};

const STATUS: Record<
  DocumentStatus,
  { label: string; tone: "success" | "warning" | "danger" | "info" | "neutral" }
> = {
  queued: { label: "Queued", tone: "neutral" },
  processing: { label: "Processing", tone: "info" },
  needs_review: { label: "Needs review", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

/** Status is always a dot and a word, never colour alone. */
export function StatusBadge({ status, className }: { status: DocumentStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex whitespace-nowrap", className)}>
      <StatusPill status={s.label} tone={s.tone} />
    </span>
  );
}

/** Marks invoices that are made up, so nobody mistakes them for real business documents. */
export function SyntheticBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex", className)}
      title="A made-up invoice from the synthetic dataset"
    >
      <Badge mono>Synthetic</Badge>
    </span>
  );
}

/** A checked value: the one ornament, used wherever a value has been verified. */
export function Tick({ className, title = "Checked" }: { className?: string; title?: string }) {
  const a11y = title ? { role: "img", "aria-label": title } : { "aria-hidden": true };
  return (
    <svg viewBox="0 0 20 20" {...a11y} className={cn("text-success size-4 shrink-0", className)}>
      <path
        d="M4 10.5l3.6 3.6L16 5.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SeverityIcon({
  severity,
  className,
}: {
  severity: "error" | "warning";
  className?: string;
}) {
  return severity === "error" ? (
    <CircleAlert aria-hidden className={cn("text-danger size-4 shrink-0", className)} />
  ) : (
    <TriangleAlert aria-hidden className={cn("text-warning size-4 shrink-0", className)} />
  );
}

/** Confidence as a number with its band in words for screen readers; colour is a hint only. */
export function Confidence({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-fg-muted">-</span>;
  const pct = Math.round(value * 100);
  const band = value >= 0.9 ? "high" : value >= 0.5 ? "medium" : "low";
  const tone = { high: "text-success", medium: "text-warning", low: "text-danger" }[band];
  return (
    <span className={cn("tabular font-medium", tone)}>
      {pct}%<span className="sr-only"> ({band} confidence)</span>
    </span>
  );
}
