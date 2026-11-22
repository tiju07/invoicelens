import type { Metadata } from "next";

import { ScreenHeader } from "@/components/layout/app-shell";
import { RedactTool } from "@/components/redact/redact-tool";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Redact",
  description: "Black out personal details on an invoice image in the browser.",
  alternates: { canonical: canonical("/app/redact") },
};

export default function RedactPage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 [&>*]:min-w-0">
      <ScreenHeader
        title="Redact before you upload"
        description="Black out personal details on a real invoice. Keep GSTINs, invoice numbers and amounts: they are what the benchmark scores. The image never leaves your browser."
      />
      <RedactTool />
    </div>
  );
}
