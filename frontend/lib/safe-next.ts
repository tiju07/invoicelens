/** Only follow same-origin, in-app redirect targets so `?next=` can't become an open redirect. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/app") && !next.startsWith("//") ? next : "/app";
}
