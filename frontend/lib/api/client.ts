import createClient from "openapi-fetch";

import type { paths } from "./schema";

// Same-origin calls: Caddy routes /api to FastAPI, so the session cookie rides along.
export const api = createClient<paths>({ baseUrl: "" });
