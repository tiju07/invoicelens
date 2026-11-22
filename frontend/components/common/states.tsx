import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/design-system";

/** Inline error with a retry, used by every screen that loads data. */
export function ErrorState({
  message,
  onRetry,
  children,
}: {
  message: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="border-danger/30 bg-danger-soft text-fg-2 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"
    >
      <CircleAlert aria-hidden className="text-danger size-4 shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      {children}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
