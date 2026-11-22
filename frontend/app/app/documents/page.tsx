import type { Metadata } from "next";

import { DocumentsView } from "@/components/documents/documents-view";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Documents",
  description: "Every processed invoice with its status, confidence and checks.",
  alternates: { canonical: canonical("/app/documents") },
};

export default function DocumentsPage() {
  return (
    <div className="mx-auto grid max-w-7xl gap-6 p-4 sm:p-6 [&>*]:min-w-0">
      <DocumentsView />
    </div>
  );
}
