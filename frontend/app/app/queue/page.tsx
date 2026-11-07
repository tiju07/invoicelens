import type { Metadata } from "next";

import { QueueView } from "@/components/queue/queue-view";

export const metadata: Metadata = { title: "Review queue" };

export default function QueuePage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Review queue</h1>
        <p className="text-muted-foreground mt-1">
          Invoices a person should look at before they reach the books.
        </p>
      </div>
      <QueueView />
    </div>
  );
}
