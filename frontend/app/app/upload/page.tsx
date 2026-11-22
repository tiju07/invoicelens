import type { Metadata } from "next";

import { ScreenHeader } from "@/components/layout/app-shell";
import { Dropzone } from "@/components/upload/dropzone";
import { SamplePicker } from "@/components/upload/sample-picker";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Upload",
  description: "Upload invoices, or run a synthetic sample through the pipeline.",
  alternates: { canonical: canonical("/app/upload") },
};

export default function UploadPage() {
  return (
    <div className="mx-auto grid max-w-5xl gap-10 p-4 sm:p-6 [&>*]:min-w-0">
      <section className="grid gap-4" aria-labelledby="upload-title">
        <ScreenHeader
          title="Upload invoices"
          description="Each invoice is read, checked against GST rules, and either approved or sent to the review queue."
        />
        <Dropzone />
      </section>
      <section id="samples" className="grid scroll-mt-16 gap-4" aria-labelledby="samples-title">
        <div>
          <h2 id="samples-title" className="text-fg text-base font-medium tracking-tight">
            Run a sample invoice
          </h2>
          <p className="text-fg-muted mt-1 max-w-prose text-sm">
            Synthetic invoices with made-up companies, in the formats Indian businesses send: Tally
            prints, e-invoices with signed QR codes, phone photos and photocopies.
          </p>
        </div>
        <SamplePicker />
      </section>
    </div>
  );
}
