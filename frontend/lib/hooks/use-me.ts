import { useQuery } from "@tanstack/react-query";

import type { Me } from "@/lib/api/backend";
import { backend } from "@/lib/api/impl";

export type { Me };

/** Current user, or `null` when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => backend.me(),
    // Static demo: the user is fixed, so the shell and page render in the prerendered HTML.
    initialData: backend.fixedUser ?? undefined,
  });
}

export function useLimits() {
  return useQuery({ queryKey: ["limits"], queryFn: () => backend.limits(), staleTime: 60_000 });
}
