/**
 * The one data interface every screen uses. Two implementations exist:
 *
 * - `live.ts`: the FastAPI backend through the generated openapi-fetch client (the default).
 * - `static.ts`: typed fixtures and an in-memory store, for the static demo build.
 *
 * Screens import `backend` from `@/lib/api/impl`. That module re-exports the live implementation;
 * the static build swaps it for `static.ts` with a Turbopack alias (see next.config.ts), so the
 * static bundle never contains the HTTP client, the session code or the login form.
 */
import type { components } from "./schema";
import type {
  DatasetOut,
  DocumentDetail,
  DocumentList,
  DocumentStatus,
  DocumentSummary,
  ExtractionOut,
  Limits,
  ModelOut,
  Queue,
  ReviewOut,
  Sample,
} from "./types";

type S = components["schemas"];
export type Me = S["Me"];
export type ReviewIn = S["ReviewIn"];
export type ExtractIn = S["ExtractIn"];
export type LoginIn = S["LoginIn"];
export type UploadResult = S["UploadResult"];

export type DocumentQuery = {
  status?: DocumentStatus;
  q?: string;
  cursor?: string;
  limit: number;
};

/** One server-sent processing event: `stage`, `extracted`, `validated`, `repaired`, `routed` or `error`. */
export type PipelineEvent = { event: string; data: Record<string, unknown> };

export type AuthApi = {
  signIn(body: LoginIn): Promise<void>;
  startDemo(): Promise<void>;
  signOut(): Promise<void>;
};

export interface Backend {
  /** `live` talks to the API; `static` is the zero-cost demo build with simulated data. */
  readonly mode: "live" | "static";
  /** Session actions. `null` in the static build, where sign-in is closed. */
  readonly auth: AuthApi | null;
  /** The user when it is known at build time (the static demo), so the shell can prerender. */
  readonly fixedUser: Me | null;

  me(): Promise<Me | null>;
  limits(): Promise<Limits>;

  documents(query: DocumentQuery): Promise<DocumentList>;
  document(id: string): Promise<DocumentDetail>;
  extractions(id: string): Promise<ExtractionOut[]>;
  extract(id: string, body: ExtractIn): Promise<DocumentSummary>;
  upload(file: File, onProgress: (fraction: number) => void): Promise<UploadResult>;
  /** A URL to download every document as CSV or JSON (a same-origin path or a blob URL). */
  exportUrl(format: "csv" | "json"): Promise<string>;

  queue(): Promise<Queue>;
  submitReview(body: ReviewIn): Promise<ReviewOut>;

  samples(): Promise<Sample[]>;
  runSample(id: string): Promise<UploadResult>;

  datasets(): Promise<DatasetOut[]>;
  exportDataset(): Promise<DatasetOut>;
  models(): Promise<ModelOut[]>;
  activateModel(id: string): Promise<ModelOut>;

  /** Live processing events for one document. Returns a function that stops listening. */
  subscribe(documentId: string, onEvent: (e: PipelineEvent) => void): () => void;

  pageImageUrl(documentId: string, pageNo: number): string;
  sampleThumbnailUrl(sampleId: string): string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
