import type { Metadata } from "next";

import { RedactTool } from "@/components/redact/redact-tool";

export const metadata: Metadata = { title: "Redact" };

export default function RedactPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Redact before you upload</h1>
        <p className="text-muted-foreground mt-1 max-w-prose">
          Black out personal details on a real invoice. Keep GSTINs, invoice numbers and amounts:
          they are what the benchmark scores.
        </p>
      </div>
      <RedactTool />
    </div>
  );
}
