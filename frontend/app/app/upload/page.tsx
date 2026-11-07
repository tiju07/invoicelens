import type { Metadata } from "next";

import { Dropzone } from "@/components/upload/dropzone";
import { SamplePicker } from "@/components/upload/sample-picker";

export const metadata: Metadata = { title: "Upload" };

export default function UploadPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 p-4 sm:p-6">
      <section className="flex flex-col gap-4" aria-labelledby="upload-title">
        <div>
          <h1 id="upload-title" className="text-2xl font-semibold tracking-tight">
            Upload invoices
          </h1>
          <p className="text-muted-foreground mt-1 max-w-prose">
            Each invoice is read, checked against GST rules and either approved or sent to the
            review queue.
          </p>
        </div>
        <Dropzone />
      </section>
      <section
        id="samples"
        className="flex scroll-mt-6 flex-col gap-4"
        aria-labelledby="samples-title"
      >
        <div>
          <h2 id="samples-title" className="text-lg font-semibold tracking-tight">
            Or try a sample invoice
          </h2>
          <p className="text-muted-foreground mt-1 max-w-prose">
            Synthetic invoices with made-up companies, in the formats real Indian businesses send:
            Tally prints, e-invoices with signed QR codes, phone photos, photocopies.
          </p>
        </div>
        <SamplePicker />
      </section>
    </div>
  );
}
