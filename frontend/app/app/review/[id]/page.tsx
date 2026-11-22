import type { Metadata } from "next";

import { ReviewScreen } from "@/components/review/review-screen";
import { FAILED_DOCUMENT, runs } from "@/lib/demo/fixtures";
import { IS_STATIC } from "@/lib/site";

export const metadata: Metadata = { title: "Review", robots: { index: false } };

// The static build pre-renders one page per demo document; the live app renders on request.
export const generateStaticParams = IS_STATIC
  ? async () => [...runs.map((r) => r.document_id), FAILED_DOCUMENT.id].map((id) => ({ id }))
  : undefined;

export default async function ReviewPage({ params }: PageProps<"/app/review/[id]">) {
  const { id } = await params;
  return <ReviewScreen documentId={id} />;
}
