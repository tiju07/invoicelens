"use client";

import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import Link from "next/link";

import { Confidence, StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, unwrap } from "@/lib/api/client";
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
    queryFn: async () => unwrap(await api.GET("/api/review/queue")),
    refetchInterval: 10_000,
  });
  if (q.isPending)
    return <Skeleton role="status" className="h-72 w-full" aria-label="Loading the queue" />;
  if (q.isError)
    return (
      <div role="alert" className="flex items-center gap-3">
        {q.error.message}
        <Button variant="outline" onClick={() => void q.refetch()}>
          Try again
        </Button>
      </div>
    );
  const { counts, items } = q.data;
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COUNTS.map((c) => (
          <div key={c.key} className="bg-card rounded-lg border p-4">
            <dt className="text-muted-foreground text-sm">{c.label}</dt>
            <dd className="num mt-1 text-2xl font-semibold">
              {counts[c.key] + (c.key === "processing" ? counts.queued : 0)}
            </dd>
          </div>
        ))}
      </dl>
      {items.length === 0 ? (
        <div className="bg-card flex flex-col items-center gap-3 rounded-lg border p-10 text-center">
          <ListChecks aria-hidden className="text-muted-foreground size-8" />
          <p className="font-medium">Nothing to review.</p>
          <p className="text-muted-foreground max-w-prose text-sm">
            Invoices that pass every check with high confidence are approved automatically. The rest
            land here.
          </p>
          <Button asChild variant="outline">
            <Link href="/app/upload">Upload more invoices</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              Least confident first: these are the likeliest to hold a real error.
            </p>
            <Button asChild className="min-h-11">
              <Link href={`/app/review/${items[0]?.id}`}>Start reviewing</Link>
            </Button>
          </div>
          <ol className="flex flex-col gap-2">
            {items.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/app/review/${d.id}`}
                  className="bg-card hover:border-foreground/30 grid gap-x-4 gap-y-1 rounded-lg border p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {d.supplier_name ?? d.filename}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {d.invoice_number ?? "No invoice number"} · {formatDate(d.invoice_date)}
                    </span>
                  </span>
                  <span className="num text-sm">{formatINR(d.grand_total)}</span>
                  <span className="text-sm">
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
        </>
      )}
    </div>
  );
}
