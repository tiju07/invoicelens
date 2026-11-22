"use client";

import { CircleX, LoaderCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { StatusBadge, Tick } from "@/components/common/status";
import type { DocumentStatus } from "@/lib/api/types";
import { useDocumentEvents } from "@/lib/sse";

import { describe } from "./describe";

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
      <ol
        aria-live="polite"
        aria-label="Processing steps"
        className="flex flex-col gap-1 text-[13px]"
      >
        {events.length === 0 && (
          <li className="text-fg-muted flex items-center gap-2">
            <LoaderCircle aria-hidden className="size-4 animate-spin" /> Waiting in the queue
          </li>
        )}
        {events.map((e, i) => {
          const current = i === events.length - 1 && !done;
          return (
            <li key={`${e.event}-${i}`} className="flex items-start gap-2">
              {e.event === "error" ? (
                <CircleX aria-hidden className="text-danger mt-0.5 size-4 shrink-0" />
              ) : e.event === "validated" && Number(e.data.errors) > 0 ? (
                <TriangleAlert aria-hidden className="text-warning mt-0.5 size-4 shrink-0" />
              ) : current ? (
                <LoaderCircle
                  aria-hidden
                  className="text-accent mt-0.5 size-4 shrink-0 animate-spin"
                />
              ) : (
                <Tick className="mt-0.5" title="" />
              )}
              <span className={current ? "text-fg font-medium" : "text-fg-2"}>{describe(e)}</span>
            </li>
          );
        })}
      </ol>
      {status && (
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={status} />
          {status !== "failed" && (
            <Link
              className="text-accent-ink text-sm font-medium underline underline-offset-4"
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
