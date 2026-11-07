import type { components } from "./schema";

type S = components["schemas"];
export type Check = S["Check"];
export type DocumentSummary = S["DocumentSummary"];
export type DocumentDetail = S["DocumentDetail"];
export type DocumentList = S["DocumentList"];
export type ExtractionOut = S["ExtractionOut"];
export type DraftInvoice = S["DraftInvoice"];
export type DraftLineItem = S["DraftLineItem"];
export type DraftParty = S["DraftParty"];
export type FieldMeta = S["FieldMeta"];
export type ReviewOut = S["ReviewOut"];
export type Queue = S["Queue"];
export type Sample = S["Sample"];
export type Limits = S["Limits"];
export type ModelOut = S["ModelOut"];
export type DatasetOut = S["DatasetOut"];
export type DocumentStatus = DocumentSummary["status"];

/** Pull the human-readable message out of a FastAPI error body. */
export function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0] && typeof detail[0] === "object" && "msg" in detail[0]) {
      return String((detail[0] as { msg: unknown }).msg);
    }
  }
  return fallback;
}
export type GSTInvoiceIn = S["GSTInvoice-Input"];
