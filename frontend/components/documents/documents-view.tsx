"use client";

import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, FileStack, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { Confidence, StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { DocumentStatus, DocumentSummary } from "@/lib/api/types";
import { formatDate, formatINR, formatUSD } from "@/lib/format";

import { useDocuments } from "./use-documents";

const features = tableFeatures({});
const col = createColumnHelper<typeof features, DocumentSummary>();
const BACKEND_LABEL: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "Fine-tuned VLM",
  fake: "Offline demo",
};

const columns = col.columns([
  col.accessor("filename", {
    header: "File",
    cell: (c) => (
      <Link
        href={`/app/review/${c.row.original.id}`}
        className="block max-w-56 truncate font-medium underline-offset-4 hover:underline"
      >
        {c.getValue()}
      </Link>
    ),
  }),
  col.accessor("supplier_name", {
    header: "Supplier",
    cell: (c) => <span className="block max-w-48 truncate">{c.getValue() ?? "–"}</span>,
  }),
  col.accessor("invoice_number", {
    header: "Invoice no.",
    cell: (c) => <span className="font-mono text-xs">{c.getValue() ?? "–"}</span>,
  }),
  col.accessor("invoice_date", {
    header: "Date",
    cell: (c) => <span className="num whitespace-nowrap">{formatDate(c.getValue())}</span>,
  }),
  col.accessor("grand_total", {
    header: () => <span className="block text-right">Total</span>,
    cell: (c) => (
      <span className="num block text-right whitespace-nowrap">{formatINR(c.getValue())}</span>
    ),
  }),
  col.accessor("backend", {
    header: "Backend",
    cell: (c) => BACKEND_LABEL[c.getValue() ?? ""] ?? c.getValue() ?? "–",
  }),
  col.accessor("confidence", {
    header: "Confidence",
    cell: (c) => <Confidence value={c.getValue()} />,
  }),
  col.accessor("status", { header: "Status", cell: (c) => <StatusBadge status={c.getValue()} /> }),
  col.accessor("cost_usd", {
    header: () => <span className="block text-right">Cost</span>,
    cell: (c) => (
      <span className="num text-muted-foreground block text-right">{formatUSD(c.getValue())}</span>
    ),
  }),
]);

const STATUSES: { value: DocumentStatus | "all"; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "needs_review", label: "Needs review" },
  { value: "approved", label: "Approved" },
  { value: "processing", label: "Processing" },
  { value: "queued", label: "Queued" },
  { value: "failed", label: "Failed" },
];

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="bg-card flex flex-col items-center gap-3 rounded-lg border p-10 text-center">
      <FileStack aria-hidden className="text-muted-foreground size-8" />
      <p className="font-medium">
        {filtered ? "No documents match these filters." : "No documents yet."}
      </p>
      {!filtered && (
        <Button asChild>
          <Link href="/app/upload">Upload an invoice</Link>
        </Button>
      )}
    </div>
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-0 flex-1 basis-56">
          <label htmlFor="doc-search" className="sr-only">
            Search by file name
          </label>
          <Search
            aria-hidden
            className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            id="doc-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search file names"
            className="h-11 pl-9"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as DocumentStatus | "all")}>
          <SelectTrigger className="h-11 w-44" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11">
              <Download aria-hidden /> Export approved
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a href="/api/exports?format=csv" download>
                CSV, one row per line item
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="/api/exports?format=json" download>
                JSON, schema-locked
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {query.isPending ? (
        <div
          className="flex flex-col gap-2"
          role="status"
          aria-busy="true"
          aria-label="Loading documents"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <div role="alert" className="bg-card flex items-center gap-3 rounded-lg border p-4">
          {query.error.message}
          <Button variant="outline" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState filtered={filtered} />
      ) : (
        <>
          {/* Phones: one card per document. */}
          <ul className="flex flex-col gap-2 sm:hidden" aria-label="Documents">
            {rows.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/app/review/${d.id}`}
                  className="bg-card flex flex-col gap-1 rounded-lg border p-3"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-medium">
                      {d.supplier_name ?? d.filename}
                    </span>
                    <StatusBadge status={d.status} />
                  </span>
                  <span className="text-muted-foreground flex justify-between gap-2 text-sm">
                    <span className="truncate font-mono text-xs">
                      {d.invoice_number ?? d.filename}
                    </span>
                    <span className="num text-foreground">{formatINR(d.grand_total)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div
            ref={scrollRef}
            className="bg-card hidden max-h-[70vh] overflow-auto rounded-lg border sm:block"
          >
            <table className="w-full text-sm">
              <caption className="sr-only">Documents, newest first</caption>
              <thead className="bg-card sticky top-0 z-10 border-b">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        scope="col"
                        className="text-muted-foreground px-3 py-2.5 text-left font-medium whitespace-nowrap"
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
                      className="hover:bg-muted/60 cursor-pointer border-b last:border-0"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a")) return;
                        router.push(`/app/review/${row.original.id}`);
                      }}
                    >
                      {row.getAllCells().map((cell) => (
                        <td key={cell.id} className="h-12 px-3 align-middle">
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
          {query.isFetchingNextPage && (
            <p className="text-muted-foreground text-sm">Loading more…</p>
          )}
        </>
      )}
    </div>
  );
}
