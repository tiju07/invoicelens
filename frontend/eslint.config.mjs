import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
  // The vendored design system is framework-neutral (plain <a> links, a theme hook that reads the
  // DOM after mount). These two Next/React-compiler rules do not apply to it; see
  // docs/DESIGN_SYSTEM_REQUESTS.md.
  {
    files: ["design-system/**"],
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "playwright-report/**",
    "test-results/**",
    "build/**",
    "next-env.d.ts",
    "lib/api/schema.d.ts",
  ]),
]);
