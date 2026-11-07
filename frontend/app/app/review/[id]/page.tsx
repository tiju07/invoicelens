import type { Metadata } from "next";

import { ReviewScreen } from "@/components/review/review-screen";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ params }: PageProps<"/app/review/[id]">) {
  const { id } = await params;
  return <ReviewScreen documentId={id} />;
}
