import createClient from "openapi-fetch";

import { ApiError, type Backend, type PipelineEvent, type UploadResult } from "./backend";
import type { paths } from "./schema";
import { errorMessage } from "./types";

// Same-origin calls: Caddy routes /api to FastAPI, so the session cookie rides along.
const api = createClient<paths>({ baseUrl: "" });

/** Return the body of a successful openapi-fetch result, or throw an ApiError with the server's message. */
function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.ok && result.data !== undefined) return result.data;
  throw new ApiError(
    result.response.status,
    errorMessage(result.error, `Request failed (HTTP ${result.response.status}).`),
  );
}

async function ok(result: { error?: unknown; response: Response }, fallback: string) {
  if (!result.response.ok)
    throw new ApiError(result.response.status, errorMessage(result.error, fallback));
}

const EVENTS = ["stage", "extracted", "validated", "repaired", "routed", "error"];
const TERMINAL = new Set(["routed", "error"]);
const FINISHED = new Set(["approved", "needs_review", "failed"]);

/** XHR rather than fetch: fetch still can't report upload progress. */
function uploadFile(file: File, onProgress: (fraction: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as UploadResult);
      else {
        const detail = (xhr.response as { detail?: unknown } | null)?.detail;
        reject(
          new Error(typeof detail === "string" ? detail : `Upload failed (HTTP ${xhr.status}).`),
        );
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed: check your connection and try again."));
    const body = new FormData();
    body.append("file", file);
    xhr.send(body);
  });
}

/**
 * Server-sent events for one document. If the stream can't be opened (proxy, offline, browser
 * support) it falls back to polling the document every 2 s.
 */
function subscribe(documentId: string, onEvent: (e: PipelineEvent) => void): () => void {
  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const poll = () => {
    timer = setInterval(async () => {
      const { data } = await api.GET("/api/documents/{document_id}", {
        params: { path: { document_id: documentId } },
      });
      if (!closed && data && FINISHED.has(data.status)) {
        if (timer) clearInterval(timer);
        onEvent({
          event: data.status === "failed" ? "error" : "routed",
          data: { status: data.status },
        });
      }
    }, 2000);
  };
  if (typeof EventSource === "undefined") {
    poll();
    return () => {
      closed = true;
      if (timer) clearInterval(timer);
    };
  }
  const source = new EventSource(`/api/documents/${documentId}/events`);
  for (const name of EVENTS) {
    source.addEventListener(name, ((msg: MessageEvent<string>) => {
      onEvent({ event: name, data: JSON.parse(msg.data) as Record<string, unknown> });
      if (TERMINAL.has(name)) {
        closed = true;
        source.close();
      }
    }) as EventListener);
  }
  source.onerror = () => {
    if (closed) return;
    source.close();
    poll();
  };
  return () => {
    closed = true;
    source.close();
    if (timer) clearInterval(timer);
  };
}

export const backend: Backend = {
  mode: "live",
  fixedUser: null,
  auth: {
    async signIn(body) {
      await ok(await api.POST("/api/auth/login", { body }), "Sign-in failed. Try again.");
    },
    async startDemo() {
      await ok(await api.POST("/api/auth/demo"), "The demo is unavailable right now.");
    },
    async signOut() {
      await api.POST("/api/auth/logout");
    },
  },

  async me() {
    try {
      return unwrap(await api.GET("/api/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  limits: async () => unwrap(await api.GET("/api/limits")),

  documents: async ({ status, q, cursor, limit }) =>
    unwrap(await api.GET("/api/documents", { params: { query: { status, q, cursor, limit } } })),
  document: async (id) =>
    unwrap(
      await api.GET("/api/documents/{document_id}", { params: { path: { document_id: id } } }),
    ),
  extractions: async (id) =>
    unwrap(
      await api.GET("/api/documents/{document_id}/extractions", {
        params: { path: { document_id: id } },
      }),
    ),
  extract: async (id, body) =>
    unwrap(
      await api.POST("/api/documents/{document_id}/extract", {
        params: { path: { document_id: id } },
        body,
      }),
    ),
  upload: uploadFile,
  exportUrl: async (format) => `/api/exports?format=${format}`,

  queue: async () => unwrap(await api.GET("/api/review/queue")),
  submitReview: async (body) => unwrap(await api.POST("/api/reviews", { body })),

  samples: async () => unwrap(await api.GET("/api/samples")),
  runSample: async (id) =>
    unwrap(await api.POST("/api/samples/{sample_id}/use", { params: { path: { sample_id: id } } })),

  datasets: async () => unwrap(await api.GET("/api/datasets")),
  exportDataset: async () => unwrap(await api.POST("/api/datasets/export")),
  models: async () => unwrap(await api.GET("/api/models")),
  activateModel: async (id) =>
    unwrap(
      await api.POST("/api/models/{model_id}/activate", { params: { path: { model_id: id } } }),
    ),

  subscribe,
  pageImageUrl: (documentId, n) => `/api/documents/${documentId}/pages/${n}/image`,
  sampleThumbnailUrl: (id) => `/api/samples/${id}/thumbnail`,
};
