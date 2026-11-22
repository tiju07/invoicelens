"use client";

import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, FileStack, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";

import { BACKEND_LABEL, Confidence, StatusBadge, SyntheticBadge } from "@/components/common/status";
import { ErrorState } from "@/components/common/states";
import { ScreenHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, Input, Skeleton, Tabs } from "@/design-system";
import { backend } from "@/lib/api/impl";
import type { DocumentStatus, DocumentSummary } from "@/lib/api/types";
import { formatDate, formatINR, formatUSD } from "@/lib/format";

import { useDocuments } from "./use-documents";

const features = tableFeatures({});
const col = createColumnHelper<typeof features, DocumentSummary>();

const baseColumns = [
  col.accessor("filename", {
    header: "File",
    cell: (c) => (
      <span className="flex items-center gap-2">
        <Link
          href={`/app/review/${c.row.original.id}`}
          className="text-fg block max-w-56 truncate font-medium underline-offset-4 hover:underline"
        >
          {c.getValue()}
        </Link>
        {c.row.original.source === "demo_sample" && <SyntheticBadge />}
      </span>
    ),
  }),
  col.accessor("supplier_name", {
    header: "Supplier",
    cell: (c) => <span className="block max-w-48 truncate">{c.getValue() ?? "–"}</span>,
  }),
  col.accessor("invoice_number", {
    header: "Invoice no.",
    cell: (c) => <span className="font-mono text-xs whitespace-nowrap">{c.getValue() ?? "–"}</span>,
  }),
  col.accessor("invoice_date", {
    header: "Date",
    cell: (c) => <span className="tabular whitespace-nowrap">{formatDate(c.getValue())}</span>,
  }),
  col.accessor("grand_total", {
    header: () => <span className="block text-right">Total</span>,
    cell: (c) => (
      <span className="text-fg tabular block text-right whitespace-nowrap">
        {formatINR(c.getValue())}
      </span>
    ),
  }),
  col.accessor("confidence", {
    header: () => <span className="block text-right">Confidence</span>,
    cell: (c) => (
      <span className="block text-right">
        <Confidence value={c.getValue()} />
      </span>
    ),
  }),
  col.accessor("status", { header: "Status", cell: (c) => <StatusBadge status={c.getValue()} /> }),
];

// Which backend read the invoice, and what it cost, only vary in the live app; the static demo
// runs the free offline backend for every document.
const columns = col.columns(
  backend.mode === "live"
    ? [
        ...baseColumns,
        col.accessor("backend", {
          header: "Read by",
          cell: (c) => (
            <span className="text-fg-muted whitespace-nowrap">
              {BACKEND_LABEL[c.getValue() ?? ""] ?? c.getValue() ?? "–"}
            </span>
          ),
        }),
        col.accessor("cost_usd", {
          header: () => <span className="block text-right">Cost</span>,
          cell: (c) => (
            <span className="text-fg-muted tabular block text-right">
              {formatUSD(c.getValue())}
            </span>
          ),
        }),
      ]
    : baseColumns,
);

const STATUSES: { id: DocumentStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "needs_review", label: "Needs review" },
  { id: "approved", label: "Approved" },
  { id: "processing", label: "Processing" },
  { id: "failed", label: "Failed" },
];

async function download(format: "csv" | "json") {
  try {
    const url = await backend.exportUrl(format);
    const a = document.createElement("a");
    a.href = url;
    a.download = `invoicelens-approved.${format}`;
    a.click();
    if (url.startsWith("blob:")) {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Downloaded invoicelens-approved.${format}`, {
        description: "Built in your browser from the demo workspace. Synthetic data.",
      });
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "The export failed.");
  }
}

function ExportMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-11 sm:h-9">
          <Download aria-hidden /> Export approved
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={() => void download("json")}>
          JSON, schema-locked
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void download("csv")}>
          CSV, one row per line item
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DocumentsView() {
  const router = useRouter();
  const [status, setStatus] = useState<DocumentStatus | "all">("all");
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const query = useDocuments(status, q);
  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const table = useTable({ features, columns, data: rows });
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 49,
    overscan: 12,
  });
  const items = virtualizer.getVirtualItems();
  const last = items.at(-1);

  useEffect(() => {
    if (last && last.index >= rows.length - 20 && query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }, [last, rows.length, query]);

  const filtered = status !== "all" || q !== "";
  const paddingTop = items[0]?.start ?? 0;
  const paddingBottom = last ? virtualizer.getTotalSize() - last.end : 0;

  return (
    <div className="grid min-w-0 gap-5 [&>*]:min-w-0">
      <ScreenHeader
        title="Documents"
        description="Every processed invoice, newest first, with its status and confidence."
        actions={<ExportMenu />}
      />
      <div className="grid gap-3 md:flex md:items-end md:justify-between">
        <div className="-mb-px [scrollbar-width:none] overflow-x-auto">
          <Tabs
            label="Filter by status"
            items={STATUSES}
            value={status}
            onChange={setStatus}
            className="w-max min-w-full"
          />
        </div>
        <div className="relative md:w-72">
          <label htmlFor="doc-search" className="sr-only">
            Search documents
          </label>
          <Search
            aria-hidden
            className="text-fg-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            id="doc-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="File, supplier or invoice number"
            className="h-11 pl-9 text-sm md:h-9"
          />
        </div>
      </div>

      {query.isPending ? (
        <div className="grid gap-2" role="status" aria-busy="true" aria-label="Loading documents">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FileStack className="size-5" aria-hidden />}
          title={filtered ? "No documents match" : "No documents yet"}
          description={
            filtered
              ? "Try another status or a shorter search."
              : "Upload an invoice or run a sample to see it here."
          }
          action={
            filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setStatus("all");
                  setSearch("");
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button asChild>
                <Link href="/app/upload">
                  <Upload aria-hidden /> Upload an invoice
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          {/* Phones: one card per document. */}
          <ul
            className="divide-line border-line bg-surface divide-y overflow-hidden rounded-lg border md:hidden"
            aria-label="Documents"
          >
            {rows.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/app/review/${d.id}`}
                  className="hover:bg-surface-2 grid gap-1.5 px-4 py-3 transition-colors"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-fg min-w-0 truncate font-medium">
                      {d.supplier_name ?? d.filename}
                    </span>
                    <StatusBadge status={d.status} />
                  </span>
                  <span className="text-fg-muted flex items-center justify-between gap-3 text-[13px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-mono text-xs">
                        {d.invoice_number ?? d.filename}
                      </span>
                      {d.source === "demo_sample" && <SyntheticBadge />}
                    </span>
                    <span className="text-fg tabular shrink-0">{formatINR(d.grand_total)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div
            ref={scrollRef}
            className="border-line bg-surface relative hidden max-h-[70vh] overflow-auto rounded-lg border md:block"
          >
            <table className="w-full border-collapse text-left text-[13px]">
              <caption className="sr-only">Documents, newest first</caption>
              <thead className="bg-bg-subtle sticky top-0 z-10">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        scope="col"
                        className="label border-line border-b px-4 py-2.5 whitespace-nowrap"
                      >
                        {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {paddingTop > 0 && <tr aria-hidden style={{ height: paddingTop }} />}
                {items.map((v) => {
                  const row = table.getRowModel().rows[v.index];
                  if (!row) return null;
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-surface-2 cursor-pointer transition-colors duration-100"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a")) return;
                        router.push(`/app/review/${row.original.id}`);
                      }}
                    >
                      {row.getAllCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="border-line text-fg-2 h-12 border-b px-4 align-middle"
                        >
                          <table.FlexRender cell={cell} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {paddingBottom > 0 && <tr aria-hidden style={{ height: paddingBottom }} />}
              </tbody>
            </table>
          </div>
          {query.isFetchingNextPage && <p className="text-fg-muted text-sm">Loading more</p>}
        </>
      )}
    </div>
  );
}
