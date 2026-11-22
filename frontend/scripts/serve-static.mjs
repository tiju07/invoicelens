// Serves the static export the way Cloudflare Pages does: `dir/` -> `dir/index.html`, unknown
// paths -> `404.html` with status 404, the headers from `_headers`, and gzip for text, so
// Lighthouse measures what visitors download.
// Used by `pnpm preview:static` and the static Playwright suite. No dependencies.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { createGzip } from "node:zlib";

const root = process.argv[2] ?? "out";
const port = Number(process.argv[3] ?? 3161);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// Only the global `/*` block of _headers is applied; that is all this project's file uses besides caching.
const headers = {};
const headersFile = join(root, "_headers");
if (existsSync(headersFile)) {
  let global = false;
  for (const line of readFileSync(headersFile, "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!line.startsWith(" ")) global = line.trim() === "/*";
    else if (global) {
      const i = line.indexOf(":");
      headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
}

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, clean);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  else if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

createServer((req, res) => {
  const file = resolve(req.url ?? "/");
  const path = file ?? join(root, "404.html");
  const type = TYPES[extname(path)] ?? "application/octet-stream";
  const gzip =
    /gzip/.test(req.headers["accept-encoding"] ?? "") &&
    /^(text\/|application\/(json|xml)|image\/svg)/.test(type);
  res.writeHead(file ? 200 : 404, {
    ...headers,
    "Content-Type": type,
    ...(gzip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}),
  });
  const body = createReadStream(path);
  (gzip ? body.pipe(createGzip()) : body).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Serving ${root} at http://127.0.0.1:${port}`));
