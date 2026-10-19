import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_PRODUCT_NAME: process.env.PRODUCT_NAME ?? "InvoiceLens" },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The landing page arrives in Phase 4; until then the root goes straight to sign-in.
  redirects: async () => [{ source: "/", destination: "/login", permanent: false }],
  // Behind Caddy, /api never reaches Next. This only serves `pnpm dev` without the proxy.
  rewrites: async () => [
    {
      source: "/api/:path*",
      destination: `${process.env.API_URL ?? "http://localhost:8000"}/api/:path*`,
    },
  ],
};

export default nextConfig;
