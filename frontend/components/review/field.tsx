"use client";

import { Wand2 } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";

import { SeverityIcon, Tick } from "@/components/common/status";
import { Input, cn } from "@/design-system";

import type { FormInvoice } from "./form-model";
import { sameValue } from "./form-model";
import { fieldId, useReview } from "./review-context";

type Props = {
  path: string;
  label: string;
  mono?: boolean;
  numeric?: boolean;
  type?: "text" | "date";
  placeholder?: string;
  className?: string;
  hideLabel?: boolean;
};

function getError(errors: unknown, path: string): string | undefined {
  let node: unknown = errors;
  for (const part of path.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
  const msg = (node as { message?: unknown } | undefined)?.message;
  return typeof msg === "string" ? msg : undefined;
}

export function Field({
  path,
  label,
  mono,
  numeric,
  type = "text",
  placeholder,
  className,
  hideLabel,
}: Props) {
  const { register, formState, control } = useFormContext<FormInvoice>();
  const { issues, verified, meta, original, readOnly } = useReview();
  const value = useWatch({ control, name: path as never }) as unknown as string;
  const id = fieldId(path);
  const shapeError = getError(formState.errors, path);
  const fieldIssues = issues[path] ?? [];
  const m = meta[path];
  const edited =
    original[path] !== undefined && !sameValue(String(value ?? ""), original[path] ?? "");
  const lowConfidence =
    !edited && m?.confidence !== null && m?.confidence !== undefined && m.confidence < 0.6;
  const ok = !shapeError && fieldIssues.length === 0 && verified.has(path) && !edited;
  const describedBy = [
    shapeError || fieldIssues.length ? `${id}-issues` : null,
    lowConfidence || edited || m?.source === "repair" ? `${id}-note` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const worst =
    shapeError || fieldIssues.some((i) => i.severity === "error")
      ? "error"
      : fieldIssues.length
        ? "warning"
        : null;

  return (
    // `relative` contains the visually-hidden label, which is absolutely positioned.
    <div className={cn("relative flex min-w-0 flex-col gap-1", className)}>
      <label
        htmlFor={id}
        className={cn(
          "text-fg flex items-center gap-1.5 text-[13px] font-medium",
          hideLabel && "sr-only",
        )}
      >
        {label}
        {ok && !hideLabel && <Tick className="size-3.5" title="Verified" />}
      </label>
      <Input
        id={id}
        type={type}
        inputMode={numeric ? "decimal" : undefined}
        autoComplete="off"
        spellCheck={false}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-invalid={worst === "error" || undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          "h-11 lg:h-9",
          mono && "font-mono tracking-wide uppercase",
          numeric && "tabular text-right",
          worst === "error" && "border-danger",
          worst === "warning" && "border-warning",
          lowConfidence && !worst && "border-warning/70 border-dashed",
        )}
        {...register(path as never)}
      />
      {(shapeError || fieldIssues.length > 0) && (
        <ul id={`${id}-issues`} className="flex flex-col gap-0.5 text-xs">
          {shapeError && (
            <li className="text-danger flex items-start gap-1">
              <SeverityIcon severity="error" className="mt-px size-3.5" />
              {shapeError}
            </li>
          )}
          {fieldIssues.map((i) => (
            <li
              key={i.code}
              className={cn(
                "flex items-start gap-1",
                i.severity === "error" ? "text-danger" : "text-warning",
              )}
            >
              <SeverityIcon severity={i.severity} className="mt-px size-3.5" />
              {i.message}
            </li>
          ))}
        </ul>
      )}
      {(lowConfidence || edited || m?.source === "repair") && (
        <p id={`${id}-note`} className="text-fg-muted flex items-center gap-1 text-xs">
          {edited ? (
            <>Edited (was {original[path] || "blank"})</>
          ) : m?.source === "repair" ? (
            <>
              <Wand2 aria-hidden className="size-3" /> Fixed on the model&apos;s second pass
            </>
          ) : (
            <>Low confidence: compare with the page</>
          )}
        </p>
      )}
    </div>
  );
}
