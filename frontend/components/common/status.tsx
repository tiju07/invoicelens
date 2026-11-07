import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";

import type { DocumentStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const STATUS: Record<
  DocumentStatus,
  { label: string; icon: typeof CircleCheck; className: string }
> = {
  queued: { label: "Queued", icon: CircleDashed, className: "text-muted-foreground bg-muted" },
  processing: {
    label: "Processing",
    icon: LoaderCircle,
    className: "text-accent-foreground bg-accent",
  },
  needs_review: {
    label: "Needs review",
    icon: TriangleAlert,
    className: "text-warning bg-warning-surface",
  },
  approved: { label: "Approved", icon: CircleCheck, className: "text-success bg-success-surface" },
  failed: { label: "Failed", icon: CircleX, className: "text-error bg-error-surface" },
};

/** Status is always icon + word, never colour alone. */
export function StatusBadge({ status, className }: { status: DocumentStatus; className?: string }) {
  const s = STATUS[status];
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        s.className,
        className,
      )}
    >
      <Icon aria-hidden className={cn("size-3.5", status === "processing" && "animate-spin")} />
      {s.label}
    </span>
  );
}

/** The auditor's tick: the one ornament, used wherever a value has been checked. */
export function Tick({ className, title = "Checked" }: { className?: string; title?: string }) {
  const a11y = title ? { role: "img", "aria-label": title } : { "aria-hidden": true };
  return (
    <svg viewBox="0 0 20 20" {...a11y} className={cn("text-ink size-4 shrink-0", className)}>
      <path
        d="M3.5 10.5c1.6 1.2 3 2.7 4.2 4.6 2.2-4.6 5.2-8.3 8.8-11"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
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
    <CircleAlert aria-hidden className={cn("text-error size-4 shrink-0", className)} />
  ) : (
    <TriangleAlert aria-hidden className={cn("text-warning size-4 shrink-0", className)} />
  );
}

export function Confidence({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined)
    return <span className="text-muted-foreground">–</span>;
  const pct = Math.round(value * 100);
  const tone = value >= 0.9 ? "text-success" : value >= 0.5 ? "text-warning" : "text-error";
  return <span className={cn("num font-medium", tone)}>{pct}%</span>;
}
