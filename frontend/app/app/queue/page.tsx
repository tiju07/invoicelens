import type { Metadata } from "next";

import { ScreenHeader } from "@/components/layout/app-shell";
import { QueueView } from "@/components/queue/queue-view";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Review queue",
  description: "Invoices a person should look at before they reach the books.",
  alternates: { canonical: canonical("/app/queue") },
};

export default function QueuePage() {
  return (
    <div className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-6 [&>*]:min-w-0">
      <ScreenHeader
        title="Review queue"
        description="Invoices a person should look at before they reach the books."
      />
      <QueueView />
    </div>
  );
}
