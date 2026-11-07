import type { Metadata } from "next";

import { ModelsView } from "@/components/models/models-view";

export const metadata: Metadata = { title: "Models" };

export default function ModelsPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Models and training data</h1>
        <p className="text-muted-foreground mt-1">
          The loop that turns reviewers&apos; corrections into a better model.
        </p>
      </div>
      <ModelsView />
    </div>
  );
}
