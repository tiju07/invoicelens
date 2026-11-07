import createClient from "openapi-fetch";

import type { paths } from "./schema";
import { errorMessage } from "./types";

// Same-origin calls: Caddy routes /api to FastAPI, so the session cookie rides along.
export const api = createClient<paths>({ baseUrl: "" });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Return the body of a successful openapi-fetch result, or throw an ApiError with the server's message. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.ok && result.data !== undefined) return result.data;
  throw new ApiError(
    result.response.status,
    errorMessage(result.error, `Request failed (HTTP ${result.response.status}).`),
  );
}
