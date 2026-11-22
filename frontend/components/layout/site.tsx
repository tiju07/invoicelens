import type { ReactNode } from "react";

import { SiteFooter, SiteNav } from "@/design-system";
import { PRODUCT_NAME } from "@/lib/brand";
import { IS_STATIC, TAGLINE } from "@/lib/site";

/* Public pages (landing, benchmarks, sign-in, 404) share the Foundry site nav and footer. Both
 * carry the About me link. Section anchors point at the landing page so they work from anywhere. */

const NAV_LINKS = [
  { label: "Demo", href: "/#demo" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Features", href: "/#features" },
  { label: "FAQ", href: "/#faq" },
  { label: "Sign in", href: IS_STATIC ? "/login/" : "/login" },
];

const FOOTER_LINKS = [
  { label: "Explore the app", href: IS_STATIC ? "/app/documents/" : "/app" },
  { label: "Benchmark method", href: IS_STATIC ? "/benchmarks/" : "/benchmarks" },
  { label: "Sign in", href: IS_STATIC ? "/login/" : "/login" },
];

export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteNav
        name={PRODUCT_NAME}
        links={NAV_LINKS}
        cta={{ label: "Watch the demo", href: "/#demo" }}
      />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <SiteFooter name={PRODUCT_NAME} tagline={TAGLINE} links={FOOTER_LINKS} />
    </>
  );
}

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <SiteChrome>
      <div className="container-x grid min-h-[70dvh] place-items-center py-16">{children}</div>
    </SiteChrome>
  );
}
