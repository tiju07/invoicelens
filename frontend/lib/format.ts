const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const inrPlain = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const qty = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});

type Amount = string | number | null | undefined;

/** Parse an API decimal (string) or number; null for blanks and garbage. */
export function toNumber(value: Amount): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** ₹12,34,567.80 with Indian digit grouping; an en dash for missing values. */
export function formatINR(value: Amount, withSymbol = true): string {
  const n = toNumber(value);
  if (n === null) return "–";
  return withSymbol ? inr.format(n) : inrPlain.format(n);
}

export function formatQuantity(value: Amount): string {
  const n = toNumber(value);
  return n === null ? "–" : qty.format(n);
}

export function formatUSD(value: Amount): string {
  const n = toNumber(value);
  return n === null ? "n/a" : usd.format(n);
}

/** ISO date (YYYY-MM-DD) as "14 Jun 2025"; dates are calendar dates, so no time zone shift. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/** "29AAICD5570D1ZK" -> "29 AAICD5570D 1ZK": state · PAN · entity/check, easier to proof-read. */
export function maskGSTIN(gstin: string | null | undefined): string {
  if (!gstin) return "–";
  const g = gstin.replace(/\s+/g, "").toUpperCase();
  return g.length === 15 ? `${g.slice(0, 2)} ${g.slice(2, 12)} ${g.slice(12)}` : g;
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? "–" : `${(value * 100).toFixed(digits)}%`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "–";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
