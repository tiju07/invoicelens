"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api/client";

export type StageEvent = { event: string; data: Record<string, unknown>; at: number };
const TERMINAL = new Set(["routed", "error"]);
const FINISHED = new Set(["approved", "needs_review", "failed"]);

/**
 * Live processing stages for one document over SSE. If the stream can't be opened (proxy,
 * offline, browser support) it falls back to polling the document every 2 s.
 */
export function useDocumentEvents(documentId: string | null) {
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [done, setDone] = useState(false);
  const queryClient = useQueryClient();
  const polling = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!documentId) return;
    let closed = false;
    const finish = () => {
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["document", documentId] });
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
    };
    const poll = () => {
      polling.current = setInterval(async () => {
        const { data } = await api.GET("/api/documents/{document_id}", {
          params: { path: { document_id: documentId } },
        });
        if (data && FINISHED.has(data.status)) {
          if (polling.current) clearInterval(polling.current);
          setEvents((e) => [
            ...e,
            {
              event: data.status === "failed" ? "error" : "routed",
              data: { status: data.status },
              at: Date.now(),
            },
          ]);
          finish();
        }
      }, 2000);
    };

    if (typeof EventSource === "undefined") {
      poll();
      return () => {
        if (polling.current) clearInterval(polling.current);
      };
    }
    const source = new EventSource(`/api/documents/${documentId}/events`);
    const handle = (name: string) => (msg: MessageEvent<string>) => {
      const data = JSON.parse(msg.data) as Record<string, unknown>;
      setEvents((e) => [...e, { event: name, data, at: Date.now() }]);
      if (TERMINAL.has(name)) {
        closed = true;
        source.close();
        finish();
      }
    };
    for (const name of ["stage", "extracted", "validated", "repaired", "routed", "error"]) {
      source.addEventListener(name, handle(name) as EventListener);
    }
    source.onerror = () => {
      if (closed) return;
      source.close();
      poll();
    };
    return () => {
      closed = true;
      source.close();
      if (polling.current) clearInterval(polling.current);
    };
  }, [documentId, queryClient]);

  return { events, done, last: events.at(-1) ?? null };
}
