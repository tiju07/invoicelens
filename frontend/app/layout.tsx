import type { Metadata, Viewport } from "next";

import { themeInitScript } from "@/design-system";
import { PRODUCT_NAME } from "@/lib/brand";
import { IS_STATIC, SITE_URL, TAGLINE } from "@/lib/site";

import { Providers } from "./providers";
import "./globals.css";

const description = IS_STATIC
  ? `${TAGLINE} An interactive demo of the review workflow on simulated data.`
  : TAGLINE;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${PRODUCT_NAME}: GST invoice extraction with checks`,
    template: `%s · ${PRODUCT_NAME}`,
  },
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: PRODUCT_NAME,
    title: `${PRODUCT_NAME}: GST invoice extraction with checks`,
    description,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${PRODUCT_NAME}` }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#08090a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-accent="teal" suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col">
        {/* Sets data-theme before first paint. It sits in <body>, not <head>: the chunk loader
            appends <script> tags to <head> during hydration, and an inline script there was a
            hydratable node that moved, causing React error #418 on slow devices. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <a
          href="#main"
          className="bg-fg text-bg sr-only z-[60] rounded-md px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
