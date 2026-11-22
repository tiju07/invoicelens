"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ListChecks } from "lucide-react";
import Link from "next/link";

import { Confidence, StatusBadge, SyntheticBadge } from "@/components/common/status";
import { ErrorState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/design-system";
import { backend } from "@/lib/api/impl";
import { formatDate, formatINR } from "@/lib/format";

const COUNTS = [
  { key: "needs_review", label: "Need review" },
  { key: "processing", label: "Processing" },
  { key: "approved", label: "Approved" },
  { key: "failed", label: "Failed" },
] as const;

export function QueueView() {
  const q = useQuery({
    queryKey: ["queue"],
    queryFn: () => backend.queue(),
    refetchInterval: backend.mode === "live" ? 10_000 : false,
  });
  if (q.isPending)
    return (
      <div role="status" aria-busy="true" aria-label="Loading the queue" className="grid gap-4">
        <Skeleton className="h-[92px] w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  const { counts, items } = q.data;
  return (
    <div className="grid gap-6">
      <dl className="hairline grid-cols-2 sm:grid-cols-4">
        {COUNTS.map((c) => (
          <div key={c.key} className="grid gap-1.5 px-5 py-4">
            <dt className="label">{c.label}</dt>
            <dd className="text-fg tabular text-[28px] leading-none font-medium tracking-tight">
              {counts[c.key] + (c.key === "processing" ? counts.queued : 0)}
            </dd>
          </div>
        ))}
      </dl>
      {items.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-5" aria-hidden />}
          title="Nothing to review"
          description="Invoices that pass every check with high confidence are approved on their own. The rest land here."
          action={
            <Button asChild variant="outline">
              <Link href="/app/upload">Process more invoices</Link>
            </Button>
          }
        />
      ) : (
        <section aria-labelledby="queue-list" className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="queue-list" className="text-fg-muted text-sm font-normal">
              Least confident first: these are the likeliest to hold a real error.
            </h2>
            <Button asChild className="h-11 sm:h-9">
              <Link href={`/app/review/${items[0]?.id}`}>
                Start reviewing <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
          <ol className="divide-line border-line bg-surface divide-y overflow-hidden rounded-lg border">
            {items.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/app/review/${d.id}`}
                  className="hover:bg-surface-2 grid gap-x-6 gap-y-1.5 px-4 py-3 transition-colors duration-100 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-fg truncate font-medium">
                        {d.supplier_name ?? d.filename}
                      </span>
                      {d.source === "demo_sample" && <SyntheticBadge />}
                    </span>
                    <span className="text-fg-muted block truncate font-mono text-xs">
                      {d.invoice_number ?? "No invoice number"} · {formatDate(d.invoice_date)}
                    </span>
                  </span>
                  <span className="text-fg tabular text-sm sm:text-right">
                    {formatINR(d.grand_total)}
                  </span>
                  <span className="text-fg-2 text-[13px]">
                    {d.error_count
                      ? `${d.error_count} problem${d.error_count === 1 ? "" : "s"}`
                      : "Low confidence"}{" "}
                    · <Confidence value={d.confidence} />
                  </span>
                  <StatusBadge status={d.status} />
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
