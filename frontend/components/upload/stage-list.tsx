"use client";

import { CircleX, LoaderCircle } from "lucide-react";
import Link from "next/link";

import { StatusBadge, Tick } from "@/components/common/status";
import type { DocumentStatus } from "@/lib/api/types";
import { useDocumentEvents, type StageEvent } from "@/lib/sse";

const BACKEND_NAMES: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "the fine-tuned model",
  fake: "the offline demo model",
};

function describe(e: StageEvent): string {
  const d = e.data;
  switch (e.event) {
    case "stage":
      if (d.stage === "rendering") return "Rendering pages";
      if (d.stage === "extracting" && d.backend === "vllm_vlm")
        return "Reading the invoice with the fine-tuned model (if it was idle, it starts up first, so this step takes longer)";
      if (d.stage === "extracting")
        return `Reading the invoice with ${BACKEND_NAMES[String(d.backend)] ?? d.backend}`;
      if (d.stage === "repairing")
        return `Asking the model to fix ${d.failed_checks} problem${d.failed_checks === 1 ? "" : "s"}`;
      if (d.stage === "cross-checking") return "Cross-checking with a second model";
      return String(d.stage);
    case "extracted":
      return d.qr_found ? "Read the invoice and found a signed e-invoice QR" : "Read the invoice";
    case "validated":
      return d.errors
        ? `Checked: ${d.errors} problem${d.errors === 1 ? "" : "s"} found`
        : "Checked: everything adds up";
    case "repaired":
      return d.kept ? "Fixed the flagged values" : "The retry didn't fix it; a reviewer will";
    case "routed":
      return d.status === "approved" ? "Approved automatically" : "Ready for review";
    case "error":
      return String(d.message ?? "Processing failed");
    default:
      return e.event;
  }
}

export function StageList({ documentId }: { documentId: string }) {
  const { events, done, last } = useDocumentEvents(documentId);
  const status =
    last?.event === "routed"
      ? (last.data.status as DocumentStatus)
      : last?.event === "error"
        ? "failed"
        : null;
  return (
    <div className="flex flex-col gap-2">
      <ol aria-live="polite" aria-label="Processing steps" className="flex flex-col gap-1 text-sm">
        {events.length === 0 && (
          <li className="text-muted-foreground flex items-center gap-2">
            <LoaderCircle aria-hidden className="size-4 animate-spin" /> Waiting in the queue
          </li>
        )}
        {events.map((e, i) => {
          const current = i === events.length - 1 && !done;
          return (
            <li key={`${e.event}-${i}`} className="flex items-start gap-2">
              {e.event === "error" ? (
                <CircleX aria-hidden className="text-error mt-0.5 size-4 shrink-0" />
              ) : current ? (
                <LoaderCircle aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />
              ) : (
                <Tick className="mt-0.5" title="" />
              )}
              <span className={current ? "font-medium" : undefined}>{describe(e)}</span>
            </li>
          );
        })}
      </ol>
      {status && (
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={status} />
          {status !== "failed" && (
            <Link
              className="text-primary text-sm font-medium underline underline-offset-4"
              href={`/app/review/${documentId}`}
            >
              {status === "approved" ? "View result" : "Review now"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
