"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, PackageCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, unwrap } from "@/lib/api/client";
import type { ModelOut } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

export function ModelsView() {
  const queryClient = useQueryClient();
  const models = useQuery({
    queryKey: ["models"],
    queryFn: async () => unwrap(await api.GET("/api/models")),
  });
  const datasets = useQuery({
    queryKey: ["datasets"],
    queryFn: async () => unwrap(await api.GET("/api/datasets")),
  });
  const [confirm, setConfirm] = useState<ModelOut | null>(null);

  const exportDataset = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/datasets/export")),
    onSuccess: (d) => {
      toast.success("Exported", { description: `${d.n_train} reviewed invoices in ${d.name}.` });
      void queryClient.invalidateQueries({ queryKey: ["datasets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const activate = useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST("/api/models/{model_id}/activate", { params: { path: { model_id: id } } }),
      ),
    onSuccess: () => {
      toast.success("Activated");
      void queryClient.invalidateQueries({ queryKey: ["models"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="ds-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="ds-title" className="text-lg font-semibold">
              Training data
            </h2>
            <p className="text-muted-foreground max-w-prose text-sm">
              Every invoice a reviewer approves becomes a gold label. Export them to train the next
              model. Demo uploads are never included.
            </p>
          </div>
          <Button
            className="min-h-11"
            onClick={() => exportDataset.mutate()}
            disabled={exportDataset.isPending}
          >
            <Database aria-hidden /> Export reviewed invoices
          </Button>
        </div>
        {datasets.isPending ? (
          <Skeleton className="h-24" />
        ) : datasets.isError ? (
          <p role="alert">{datasets.error.message}</p>
        ) : datasets.data.length === 0 ? (
          <p className="text-muted-foreground bg-card rounded-lg border p-4 text-sm">
            No exports yet.
          </p>
        ) : (
          <div className="bg-card relative overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">Dataset versions</caption>
              <thead className="text-muted-foreground border-b text-left">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Name
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Invoices
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Sources
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Manifest
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody>
                {datasets.data.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-mono text-xs">{d.name}</td>
                    <td className="num px-3 py-2 text-right">{d.n_train + d.n_val + d.n_test}</td>
                    <td className="px-3 py-2">
                      {Object.entries(d.source_breakdown)
                        .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                        .join(", ")}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{d.manifest_sha.slice(0, 12)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(d.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="mv-title" className="flex flex-col gap-3">
        <div>
          <h2 id="mv-title" className="text-lg font-semibold">
            Model versions
          </h2>
          <p className="text-muted-foreground max-w-prose text-sm">
            Fine-tuned models registered from training runs. Activating one records it as the live
            version; <code>training/promote.py</code> points the GPU endpoint at its files.
          </p>
        </div>
        {models.isPending ? (
          <Skeleton className="h-24" />
        ) : models.isError ? (
          <p role="alert">{models.error.message}</p>
        ) : models.data.length === 0 ? (
          <div className="bg-card flex items-center gap-3 rounded-lg border p-4 text-sm">
            <PackageCheck aria-hidden className="text-muted-foreground size-5" />
            No models registered yet. Training runs register their model here when they finish.
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {models.data.map((m) => (
              <li
                key={m.id}
                className="bg-card flex flex-wrap items-center gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.base_model}</p>
                  <p className="text-muted-foreground text-xs">
                    {m.quantization ?? "bf16"} · {m.adapter_uri ?? "merged"} ·{" "}
                    {formatDateTime(m.created_at)}
                  </p>
                </div>
                {m.eval && "field_f1" in m.eval && (
                  <span className="num text-sm">
                    Field F1 {(Number(m.eval.field_f1) * 100).toFixed(1)}%
                  </span>
                )}
                {m.is_active ? (
                  <span className="text-success bg-success-surface inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium">
                    <PackageCheck aria-hidden className="size-3.5" /> Active
                  </span>
                ) : (
                  <Button variant="outline" className="min-h-11" onClick={() => setConfirm(m)}>
                    Activate
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Activate this model?</AlertDialogTitle>
            <AlertDialogDescription>
              New documents sent to the fine-tuned backend will use {confirm?.base_model}. The
              current model stops serving.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm && activate.mutate(confirm.id)}>
              Activate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
