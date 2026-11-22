/** Site-wide constants for metadata and links. */
export const IS_STATIC = process.env.NEXT_PUBLIC_DEMO === "static";

/** Canonical URL path for a route, matching the build's trailing-slash setting. */
export function canonical(path: string): string {
  if (path === "/") return "/";
  return IS_STATIC ? `${path.replace(/\/$/, "")}/` : path.replace(/\/$/, "");
}

export const SITE_URL =
  process.env.SITE_URL ?? (IS_STATIC ? "https://invoicelens.pages.dev" : "http://localhost");

export const TAGLINE = "Validated, schema-locked JSON from Indian GST invoices.";
