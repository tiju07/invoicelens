"use client";

import { ArrowUpRight, CircleAlert, FlaskConical, WifiOff } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { ABOUT_ME_URL } from "@/design-system";
import { backend } from "@/lib/api/impl";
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
  // The static demo has nothing to lose offline.
  if (online || backend.mode === "static") return null;
  return (
    <div
      role="status"
      className="border-line bg-warning-soft text-warning flex items-center gap-2 border-b px-4 py-2 text-[13px]"
    >
      <WifiOff aria-hidden className="size-4" />
      You are offline. Changes will fail until the connection is back.
    </div>
  );
}

/** The persistent bar on every Explore screen of the static demo. */
function StaticDemoBar() {
  return (
    <div
      role="note"
      aria-label="Demo workspace"
      className="border-line bg-accent-soft text-fg-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-[13px] sm:px-5"
    >
      <span className="text-accent-ink inline-flex items-center gap-1.5 font-medium">
        <FlaskConical aria-hidden className="size-3.5" />
        Demo workspace, simulated data
      </span>
      <span className="text-fg-2">
        Synthetic invoices, processed offline. Changes stay in this tab and reset on reload.
      </span>
      <span className="ml-auto flex gap-4">
        <Link href="/" className="text-accent-ink font-medium underline-offset-4 hover:underline">
          Watch the walkthrough
        </Link>
        <a
          href={ABOUT_ME_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-ink inline-flex items-center gap-0.5 font-medium underline-offset-4 hover:underline"
        >
          About me <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      </span>
    </div>
  );
}

function LiveDemoBanner({ me }: { me: Me }) {
  const limits = useLimits();
  if (!me.is_demo) return null;
  return (
    <div className="border-line bg-accent-soft text-fg-2 border-b px-4 py-2 text-[13px] sm:px-5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <FlaskConical aria-hidden className="text-accent-ink size-4 shrink-0" />
        <span>
          This is a private demo. It is deleted after an hour, and nothing here is used for
          training. Do not upload real documents:{" "}
          <Link
            href="/app/upload#samples"
            className="text-accent-ink font-medium underline underline-offset-2"
          >
            try a sample invoice
          </Link>{" "}
          instead.
        </span>
      </p>
      {limits.data?.budget_exhausted && (
        <p className="text-warning mt-1 flex items-center gap-2 font-medium">
          <CircleAlert aria-hidden className="size-4" />
          Today&apos;s demo model budget is used up. Samples still run on the offline backend.
        </p>
      )}
    </div>
  );
}

export function DemoBanner({ me }: { me: Me }) {
  return backend.mode === "static" ? <StaticDemoBar /> : <LiveDemoBanner me={me} />;
}
