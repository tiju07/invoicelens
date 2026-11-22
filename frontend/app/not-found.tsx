import type { Metadata } from "next";
import { FileQuestion } from "lucide-react";

import { SiteChrome } from "@/components/layout/site";
import { LinkButton } from "@/design-system";
import { IS_STATIC } from "@/lib/site";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <SiteChrome>
      <div className="container-x grid min-h-[70dvh] place-items-center py-16">
        <div className="grid max-w-md justify-items-center gap-5 text-center">
          <span className="border-line bg-surface-2 text-fg-muted grid size-10 place-items-center rounded-lg border">
            <FileQuestion className="size-5" aria-hidden />
          </span>
          <span className="label">Error 404</span>
          <h1 className="text-3xl tracking-tight">This page does not exist</h1>
          <p className="text-fg-2 text-pretty">
            {IS_STATIC
              ? "The link may be wrong, or it points at a document that is not part of the demo workspace."
              : "The link may be old, or the document was deleted. Demo documents are removed after an hour."}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <LinkButton href={IS_STATIC ? "/app/documents/" : "/app/documents"}>
              Go to documents
            </LinkButton>
            <LinkButton href="/" variant="outline">
              Home
            </LinkButton>
          </div>
        </div>
      </div>
    </SiteChrome>
  );
}
