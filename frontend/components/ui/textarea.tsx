import * as React from "react";
import { cn } from "@/design-system";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-line-strong placeholder:text-fg-muted focus-visible:border-accent focus-visible:ring-accent/35 disabled:bg-surface-2 aria-invalid:border-danger aria-invalid:ring-danger/20 dark:bg-surface dark:disabled:bg-surface-3 dark:aria-invalid:border-danger/50 dark:aria-invalid:ring-danger/40 flex field-sizing-content min-h-16 w-full rounded-lg border bg-transparent px-2.5 py-2 text-base transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
