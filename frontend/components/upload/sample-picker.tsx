"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, unwrap } from "@/lib/api/client";

import { StageList } from "./stage-list";

export function SamplePicker() {
  const queryClient = useQueryClient();
  const samples = useQuery({
    queryKey: ["samples"],
    queryFn: async () => unwrap(await api.GET("/api/samples")),
    staleTime: Infinity,
  });
  const [running, setRunning] = useState<Record<string, string>>({});
  const use = useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST("/api/samples/{sample_id}/use", { params: { path: { sample_id: id } } }),
      ),
    onSuccess: (res, id) => {
      setRunning((r) => ({ ...r, [id]: res.document.id }));
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (samples.isPending) {
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="aspect-[3/4] w-full" />
        ))}
      </div>
    );
  }
  if (samples.isError) {
    return (
      <div role="alert" className="flex items-center gap-3 text-sm">
        Samples didn&apos;t load.{" "}
        <Button variant="outline" size="sm" onClick={() => void samples.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
      {samples.data.map((s) => (
        <li
          key={s.id}
          data-sample-id={s.id}
          className="bg-card flex flex-col overflow-hidden rounded-lg border"
        >
          {/* Plain img: thumbnails come from the API through Caddy, which next/image's server-side loader can't reach. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/samples/${s.id}/thumbnail`}
            alt={`Synthetic invoice: ${s.title}`}
            width={360}
            height={480}
            loading="lazy"
            className="bg-muted aspect-[3/4] w-full border-b object-cover object-top"
          />
          <div className="flex flex-1 flex-col gap-2 p-3">
            <p className="text-sm font-medium">{s.title}</p>
            <p className="text-muted-foreground text-xs">{s.description}</p>
            {running[s.id] ? (
              <StageList documentId={running[s.id] ?? ""} />
            ) : (
              <Button
                variant="outline"
                className="mt-auto min-h-11"
                disabled={use.isPending && use.variables === s.id}
                onClick={() => use.mutate(s.id)}
              >
                Process this sample
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
