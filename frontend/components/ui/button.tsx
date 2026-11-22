import { Slot } from "radix-ui";
import type * as React from "react";

import { buttonClass, cn, type ButtonVariant } from "@/design-system";

/**
 * Foundry button with `asChild` support (for links and Radix triggers). Same variants and sizes
 * as the design system's `Button`; use that one directly when no `asChild` is needed.
 */
const VARIANT: Record<string, ButtonVariant | "link"> = {
  default: "primary",
  primary: "primary",
  solid: "solid",
  secondary: "secondary",
  outline: "outline",
  ghost: "ghost",
  danger: "danger",
  link: "link",
};

const ICON = {
  icon: "size-8 px-0",
  "icon-sm": "size-7 px-0",
  "icon-lg": "size-9 px-0",
} as const;

export type UiButtonProps = React.ComponentProps<"button"> & {
  variant?: keyof typeof VARIANT;
  size?: "default" | "sm" | "lg" | keyof typeof ICON;
  asChild?: boolean;
};

export function buttonVariants({
  variant = "default",
  size = "default",
  className,
}: Pick<UiButtonProps, "variant" | "size" | "className">): string {
  const v = VARIANT[variant] ?? "primary";
  if (v === "link")
    return cn(
      "inline-flex items-center gap-1.5 font-medium text-accent-ink underline-offset-4 hover:underline",
      className,
    );
  const isIcon = size in ICON;
  const base = buttonClass(v, size === "sm" ? "sm" : size === "lg" ? "lg" : isIcon ? "sm" : "md");
  return cn(
    base,
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    isIcon && ICON[size as keyof typeof ICON],
    className,
  );
}

export function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  ...props
}: UiButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
