"use client";

import { createContext, useContext } from "react";

import type { Check, FieldMeta } from "@/lib/api/types";
import type { MirrorCheck } from "@/lib/validation-mirror";

export type ReviewState = {
  /** Failed checks for the current form values, keyed by field path (live, client-side). */
  issues: Record<string, MirrorCheck[]>;
  /** Fields the server verified (a passing check, or confirmed by the signed QR). */
  verified: Set<string>;
  meta: Record<string, FieldMeta>;
  /** Flattened values as extracted, to mark what the reviewer changed. */
  original: Record<string, string>;
  readOnly: boolean;
  serverChecks: Check[];
};

export const ReviewContext = createContext<ReviewState | null>(null);

export function useReview(): ReviewState {
  const ctx = useContext(ReviewContext);
  if (!ctx) throw new Error("useReview must be used inside <ReviewContext>");
  return ctx;
}

export const fieldId = (path: string) => `f-${path.replace(/\./g, "-")}`;

/** Move focus to a field's input (used by the checks panel's jump links). */
export function focusField(path: string) {
  const el = document.getElementById(fieldId(path));
  if (el) {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  }
}
