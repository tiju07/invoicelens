import * as React from "react";
import { cn } from "@/design-system";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "border-line-strong file:text-fg placeholder:text-fg-muted focus-visible:border-accent focus-visible:ring-accent/35 disabled:bg-surface-2 aria-invalid:border-danger aria-invalid:ring-danger/20 dark:bg-surface dark:disabled:bg-surface-3 dark:aria-invalid:border-danger/50 dark:aria-invalid:ring-danger/40 h-8 w-full min-w-0 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
