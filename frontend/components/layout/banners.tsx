"use client";

import { CircleAlert, FlaskConical, WifiOff } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { useLimits, type Me } from "@/lib/hooks/use-me";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div
      role="status"
      className="bg-warning-surface text-warning flex items-center gap-2 px-4 py-2 text-sm"
    >
      <WifiOff aria-hidden className="size-4" />
      You&apos;re offline. Changes will fail until the connection is back.
    </div>
  );
}

export function DemoBanner({ me }: { me: Me }) {
  const limits = useLimits();
  if (!me.is_demo) return null;
  return (
    <div className="bg-accent text-accent-foreground border-b px-4 py-2 text-sm">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <FlaskConical aria-hidden className="size-4 shrink-0" />
        <span>
          This is a private demo. It is deleted after an hour, and nothing here is used for
          training. Please don&apos;t upload real documents:{" "}
          <Link href="/app/upload#samples" className="font-medium underline underline-offset-2">
            try a sample invoice
          </Link>{" "}
          instead.
        </span>
      </p>
      {limits.data?.budget_exhausted && (
        <p className="mt-1 flex items-center gap-2 font-medium">
          <CircleAlert aria-hidden className="size-4" />
          Today&apos;s demo model budget is used up. Samples still run on the offline backend; see
          the benchmark for model results.
        </p>
      )}
    </div>
  );
}
