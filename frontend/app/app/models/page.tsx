import type { Metadata } from "next";

import { ScreenHeader } from "@/components/layout/app-shell";
import { ModelsView } from "@/components/models/models-view";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Models",
  description: "Training data exports from reviewed invoices, and the fine-tuned model versions.",
  alternates: { canonical: canonical("/app/models") },
};

export default function ModelsPage() {
  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-6 [&>*]:min-w-0">
      <ScreenHeader
        title="Models and training data"
        description="The loop that turns reviewers' corrections into a better model."
      />
      <ModelsView />
    </div>
  );
}
