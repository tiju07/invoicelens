"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { PRODUCT_NAME } from "@/lib/brand";
import { useMe } from "@/lib/hooks/use-me";

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();

  useEffect(() => {
    // Session expired or revoked: go to sign-in and come back here afterwards.
    if (me.data === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me.data, pathname, router]);

  async function logout() {
    await api.POST("/api/auth/logout");
    queryClient.clear();
    router.replace("/login");
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:p-2">
        Skip to content
      </a>
      <header className="flex items-center justify-between gap-4 border-b px-4 py-2">
        <span className="font-semibold">{PRODUCT_NAME}</span>
        {me.data && (
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted-foreground truncate">
              {me.data.is_demo ? "Demo reviewer" : me.data.email}
            </span>
            <Button
              variant="ghost"
              size="icon-lg"
              onClick={() => void logout()}
              aria-label="Sign out"
            >
              <LogOut aria-hidden />
            </Button>
          </div>
        )}
      </header>
      <main id="main" className="flex-1 p-4">
        {me.isError ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p>{me.error.message}</p>
            <Button variant="outline" onClick={() => void me.refetch()}>
              Retry
            </Button>
          </div>
        ) : me.data ? (
          children
        ) : (
          <p aria-live="polite" className="text-muted-foreground">
            Loading your workspace…
          </p>
        )}
      </main>
    </>
  );
}
