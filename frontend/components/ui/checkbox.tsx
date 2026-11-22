"use client";

import * as React from "react";
import { cn } from "@/design-system";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { CheckIcon } from "lucide-react";

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer border-line-strong group-has-[:focus-visible]/field-label:not-data-checked:border-line-strong focus-visible:border-accent focus-visible:ring-accent/35 aria-invalid:border-danger aria-invalid:ring-danger/20 aria-invalid:aria-checked:border-accent dark:bg-surface dark:aria-invalid:border-danger/50 dark:aria-invalid:ring-danger/40 data-checked:border-accent data-checked:bg-accent data-checked:text-accent-fg group-has-[:focus-visible]/field-label:data-checked:border-accent dark:data-checked:bg-accent relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
