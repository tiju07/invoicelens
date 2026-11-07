import { useInfiniteQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api/client";
import type { DocumentStatus } from "@/lib/api/types";

export function useDocuments(status: DocumentStatus | "all", q: string) {
  return useInfiniteQuery({
    queryKey: ["documents", status, q],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.GET("/api/documents", {
          params: {
            query: {
              status: status === "all" ? undefined : status,
              q: q || undefined,
              cursor: pageParam,
              limit: 100,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}
