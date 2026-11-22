"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { backend } from "@/lib/api/impl";

export type StageEvent = { event: string; data: Record<string, unknown>; at: number };
const TERMINAL = new Set(["routed", "error"]);

/**
 * Live processing stages for one document: server-sent events from the API, or the recorded
 * events replayed on a fixed schedule in the static demo.
 */
export function useDocumentEvents(documentId: string | null) {
  const [events, setEvents] = useState<StageEvent[]>([]);
  const [done, setDone] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!documentId) return;
    return backend.subscribe(documentId, (e) => {
      setEvents((all) => [...all, { ...e, at: Date.now() }]);
      if (TERMINAL.has(e.event)) {
        setDone(true);
        void queryClient.invalidateQueries({ queryKey: ["documents"] });
        void queryClient.invalidateQueries({ queryKey: ["document", documentId] });
        void queryClient.invalidateQueries({ queryKey: ["queue"] });
      }
    });
  }, [documentId, queryClient]);

  return { events, done, last: events.at(-1) ?? null };
}
