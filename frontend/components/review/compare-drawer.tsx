"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitCompare } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Confidence } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { api, unwrap } from "@/lib/api/client";
import { formatMs, formatUSD } from "@/lib/format";
import { useLimits, useMe } from "@/lib/hooks/use-me";
import { cn } from "@/lib/utils";

import { flatten, sameValue } from "./form-model";

const LABEL: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "Fine-tuned VLM",
  fake: "Offline demo",
};

export function CompareDrawer({ documentId }: { documentId: string }) {
  const [open, setOpen] = useState(false);
  const me = useMe();
  const limits = useLimits();
  const queryClient = useQueryClient();
  const [backend, setBackend] = useState<string>("");
  const runs = useQuery({
    queryKey: ["extractions", documentId],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/documents/{document_id}/extractions", {
          params: { path: { document_id: documentId } },
        }),
      ),
    enabled: open,
  });
  const rerun = useMutation({
    mutationFn: async (name: string) =>
      unwrap(
        await api.POST("/api/documents/{document_id}/extract", {
          params: { path: { document_id: documentId } },
          body: { backend: name },
        }),
      ),
    onSuccess: () => {
      toast.success("Queued. The comparison updates when it finishes.");
      void queryClient.invalidateQueries({ queryKey: ["document", documentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cols = runs.data ?? [];
  const flat = cols.map((c) => flatten(c.output));
  const paths = Array.from(new Set(flat.flatMap((f) => Object.keys(f)))).sort((a, b) => {
    const la = a.startsWith("line_items") ? 1 : 0;
    const lb = b.startsWith("line_items") ? 1 : 0;
    return la - lb || a.localeCompare(b, undefined, { numeric: true });
  });
  const differs = (p: string) => flat.some((f) => !sameValue(f[p] ?? "", flat[0]?.[p] ?? ""));
  const diffCount = paths.filter(differs).length;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="min-h-11">
          <GitCompare aria-hidden /> Compare backends
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-3xl">
        <SheetHeader className="border-b p-4">
          <SheetTitle>Compare backends</SheetTitle>
          <SheetDescription>
            Every extraction of this document. Rows where the backends disagree are highlighted.
          </SheetDescription>
        </SheetHeader>
        {me.data?.role === "owner" && (
          <div className="flex flex-wrap items-end gap-2 border-b p-4">
            <Select value={backend} onValueChange={setBackend}>
              <SelectTrigger className="h-11 w-56" aria-label="Backend to run">
                <SelectValue placeholder="Run another backend" />
              </SelectTrigger>
              <SelectContent>
                {(limits.data?.backends ?? []).map((b) => (
                  <SelectItem key={b.name} value={b.name} disabled={!b.available}>
                    {LABEL[b.name] ?? b.name}
                    {!b.available && " (not configured)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              className="min-h-11"
              disabled={!backend || rerun.isPending}
              onClick={() => rerun.mutate(backend)}
            >
              Run extraction
            </Button>
          </div>
        )}
        <div className="p-4">
          {runs.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : runs.isError ? (
            <p role="alert">{runs.error.message}</p>
          ) : cols.length < 2 ? (
            <p className="text-muted-foreground text-sm">
              Only one backend has read this document so far.
              {me.data?.role === "owner"
                ? " Run another one above to compare."
                : " The owner can run others to compare."}
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm">
                {diffCount === 0
                  ? "All backends agree on every field."
                  : `${diffCount} field${diffCount === 1 ? "" : "s"} differ.`}
              </p>
              <div className="relative overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <caption className="sr-only">Field values by backend</caption>
                  <thead className="bg-muted/60">
                    <tr>
                      <th scope="col" className="px-2 py-2 text-left font-medium">
                        Field
                      </th>
                      {cols.map((c) => (
                        <th key={c.id} scope="col" className="px-2 py-2 text-left font-medium">
                          <span className="block">{LABEL[c.backend] ?? c.backend}</span>
                          <span className="text-muted-foreground block font-normal">
                            <Confidence value={c.confidence} /> · {formatUSD(c.cost_usd)} ·{" "}
                            {formatMs(c.latency_ms)}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {paths.map((p) => {
                      const diff = differs(p);
                      return (
                        <tr key={p} className={cn("border-t", diff && "bg-warning-surface")}>
                          <th
                            scope="row"
                            className="px-2 py-1.5 text-left font-mono font-normal whitespace-nowrap"
                          >
                            {diff && <span className="sr-only">Differs: </span>}
                            {p}
                          </th>
                          {flat.map((f, i) => (
                            <td key={cols[i]?.id} className="px-2 py-1.5 break-all">
                              {f[p] || <span className="text-muted-foreground">–</span>}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
