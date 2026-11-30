"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useState } from "react";
import { toast } from "@/lib/toast";

import { ErrorState } from "@/components/common/states";
import { SyntheticBadge } from "@/components/common/status";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, Skeleton } from "@/design-system";
import { backend } from "@/lib/api/impl";

import { StageList } from "./stage-list";

export function SamplePicker() {
  const queryClient = useQueryClient();
  const samples = useQuery({
    queryKey: ["samples"],
    queryFn: () => backend.samples(),
    staleTime: Infinity,
  });
  const [running, setRunning] = useState<Record<string, string>>({});
  // Progress shows in a dialog so a growing stage list never stretches the card grid.
  const [shown, setShown] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (id: string) => backend.runSample(id),
    onSuccess: (res, id) => {
      setRunning((r) => ({ ...r, [id]: res.document.id }));
      setShown(id);
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (samples.isPending) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading samples"
        className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="aspect-[3/4] w-full" />
        ))}
      </div>
    );
  }
  if (samples.isError) {
    return <ErrorState message="Samples did not load." onRetry={() => void samples.refetch()} />;
  }
  const shownSample = samples.data.find((s) => s.id === shown);
  const shownDoc = shown ? running[shown] : undefined;
  return (
    <>
      <ul className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
        {samples.data.map((s) => (
          <li
            key={s.id}
            data-sample-id={s.id}
            className="border-line bg-surface flex flex-col overflow-hidden rounded-lg border"
          >
            {/* Plain img: thumbnails are static files or come from the API through Caddy. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={backend.sampleThumbnailUrl(s.id)}
              alt={`Synthetic invoice: ${s.title}`}
              width={360}
              height={480}
              loading="lazy"
              className="border-line aspect-[3/4] w-full border-b bg-white object-cover object-top"
            />
            <div className="flex flex-1 flex-col gap-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-fg text-sm font-medium">{s.title}</p>
              </div>
              <div className="flex items-center gap-2">
                <SyntheticBadge />
                <span className="text-fg-muted text-xs">{s.description}</span>
              </div>
              <Button
                variant="outline"
                className="mt-auto h-11 w-full sm:h-9"
                disabled={run.isPending && run.variables === s.id}
                leading={<Play aria-hidden className="size-3.5" />}
                onClick={() => (running[s.id] ? setShown(s.id) : run.mutate(s.id))}
              >
                {running[s.id] ? "View progress" : "Process this sample"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={!!shownDoc} onOpenChange={(open) => !open && setShown(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{shownSample?.title ?? "Sample invoice"}</DialogTitle>
            <DialogDescription>Synthetic invoice running through the pipeline.</DialogDescription>
          </DialogHeader>
          {/* Closing unmounts the list; reopening replays the run's events from the backend. */}
          {shownDoc && <StageList documentId={shownDoc} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
