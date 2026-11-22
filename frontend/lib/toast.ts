import type { ExternalToast } from "sonner";

/*
 * Toasts without loading sonner up front. sonner appends a <style> to <head> as soon as its module
 * runs; when that happened in the middle of hydration on a slow device, React threw a hydration
 * error (#418). Toasts only follow user actions, so importing sonner on first use is enough.
 */
const show = (kind: "success" | "error", message: string, opts?: ExternalToast) =>
  void import("sonner").then(({ toast }) => toast[kind](message, opts));

export const toast = {
  success: (message: string, opts?: ExternalToast) => show("success", message, opts),
  error: (message: string, opts?: ExternalToast) => show("error", message, opts),
};
