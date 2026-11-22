import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * `NEXT_PUBLIC_DEMO=static` builds the zero-cost static demo (`pnpm build:static`, output in
 * `out/`). Anything else builds the full-stack app as a standalone server (`pnpm build`).
 */
const isStatic = process.env.NEXT_PUBLIC_DEMO === "static";

// No-nonce CSP (Next.js guidance) so marketing pages stay static. Model output is only ever
// rendered as text; images and API calls are same-origin.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const shared: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_PRODUCT_NAME: process.env.PRODUCT_NAME ?? "InvoiceLens" },
};

const tailwind = {
  "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
};

const staticConfig: NextConfig = {
  ...shared,
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Only .tsx files are routes in the static build. That leaves out `proxy.ts` (a server feature a
  // static export cannot have) and the `robots.ts` / `sitemap.ts` metadata routes, whose static
  // versions are copied from `static/` into `out/` by `pnpm build:static`.
  pageExtensions: ["tsx"],
  turbopack: {
    rules: tailwind,
    // Swap the live API client and the sign-in form for their static versions, so the static
    // bundle contains no HTTP client, session code or login form.
    resolveAlias: {
      "@/lib/api/impl": "./lib/api/static.ts",
      "@/components/auth/panels": "./components/auth/panels.static.tsx",
    },
  },
};

const liveConfig: NextConfig = {
  ...shared,
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  turbopack: { rules: tailwind },
  // Behind Caddy, /api never reaches Next. This only serves `pnpm dev` without the proxy.
  rewrites: async () => [
    {
      source: "/api/:path*",
      destination: `${process.env.API_URL ?? "http://localhost:8000"}/api/:path*`,
    },
  ],
};

export default isStatic ? staticConfig : liveConfig;
