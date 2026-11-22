"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, PackageCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "@/lib/toast";

import { ErrorState } from "@/components/common/states";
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
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Skeleton,
  StatusPill,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/design-system";
import { backend } from "@/lib/api/impl";
import type { ModelOut } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

const isStatic = backend.mode === "static";

function SectionTitle({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h2 id={id} className="text-fg text-base font-medium tracking-tight">
        {title}
      </h2>
      <p className="text-fg-muted mt-1 max-w-prose text-sm text-pretty">{children}</p>
    </div>
  );
}

export function ModelsView() {
  const queryClient = useQueryClient();
  const models = useQuery({ queryKey: ["models"], queryFn: () => backend.models() });
  const datasets = useQuery({ queryKey: ["datasets"], queryFn: () => backend.datasets() });
  const [confirm, setConfirm] = useState<ModelOut | null>(null);

  const exportDataset = useMutation({
    mutationFn: () => backend.exportDataset(),
    onSuccess: (d) => {
      toast.success("Exported", {
        description: `${d.n_train} reviewed invoice${d.n_train === 1 ? "" : "s"} in ${d.name}.${isStatic ? " Simulated: kept in this tab only." : ""}`,
      });
      void queryClient.invalidateQueries({ queryKey: ["datasets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const activate = useMutation({
    mutationFn: (id: string) => backend.activateModel(id),
    onSuccess: () => {
      toast.success("Activated");
      void queryClient.invalidateQueries({ queryKey: ["models"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-10">
      <section aria-labelledby="ds-title" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionTitle id="ds-title" title="Training data">
            Every invoice a reviewer corrects and approves becomes a gold label. Export them to
            train the next model. Demo uploads are never included in the real system.
          </SectionTitle>
          <Button
            className="h-11 sm:h-9"
            onClick={() => exportDataset.mutate()}
            disabled={exportDataset.isPending}
            leading={<Database aria-hidden className="size-4" />}
          >
            {exportDataset.isPending ? "Exporting" : "Export reviewed invoices"}
          </Button>
        </div>
        {datasets.isPending ? (
          <Skeleton className="h-24" />
        ) : datasets.isError ? (
          <ErrorState message={datasets.error.message} onRetry={() => void datasets.refetch()} />
        ) : datasets.data.length === 0 ? (
          <EmptyState
            icon={<Database className="size-5" aria-hidden />}
            title="No exports yet"
            description={
              isStatic
                ? "Correct and approve an invoice in the review queue, then export it here. The export is simulated and stays in this tab."
                : "Approve reviewed invoices, then export them here."
            }
            action={
              isStatic ? (
                <Link
                  href="/app/queue"
                  className="text-accent-ink text-sm font-medium underline-offset-4 hover:underline"
                >
                  Open the review queue
                </Link>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <caption className="sr-only">Dataset versions</caption>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH className="text-right">Invoices</TH>
                <TH>Sources</TH>
                <TH>Manifest SHA-256</TH>
                <TH>Created</TH>
              </TR>
            </THead>
            <TBody>
              {datasets.data.map((d) => (
                <TR key={d.id}>
                  <TD mono>
                    <span className="flex items-center gap-2">
                      {d.name}
                      {isStatic && <Badge mono>Simulated</Badge>}
                    </span>
                  </TD>
                  <TD className="text-fg tabular text-right">{d.n_train + d.n_val + d.n_test}</TD>
                  <TD>
                    {Object.entries(d.source_breakdown)
                      .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v)}`)
                      .join(", ")}
                  </TD>
                  <TD mono>{d.manifest_sha.slice(0, 12)}</TD>
                  <TD className="whitespace-nowrap">{formatDateTime(d.created_at)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <section aria-labelledby="mv-title" className="grid gap-4">
        <SectionTitle id="mv-title" title="Model versions">
          Fine-tuned models registered from training runs. Activating one records it as the live
          version; <code className="text-[13px]">training/promote.py</code> points the GPU endpoint
          at its files.
        </SectionTitle>
        {models.isPending ? (
          <Skeleton className="h-24" />
        ) : models.isError ? (
          <ErrorState message={models.error.message} onRetry={() => void models.refetch()} />
        ) : models.data.length === 0 ? (
          <>
            <EmptyState
              icon={<PackageCheck className="size-5" aria-hidden />}
              title="No models registered"
              description="Training runs register their model here when they finish."
            />
            {isStatic && (
              <Callout tone="info" title="Why this is empty">
                The fine-tuning pipeline is built (<code className="text-[13px]">training/</code>),
                but no paid training run has been done yet, so there is no model and no result to
                show. This is the real state, not a placeholder.
              </Callout>
            )}
          </>
        ) : (
          <ul className="divide-line border-line bg-surface divide-y overflow-hidden rounded-lg border">
            {models.data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-fg truncate font-medium">{m.base_model}</p>
                  <p className="text-fg-muted text-xs">
                    {m.quantization ?? "bf16"} · {m.adapter_uri ?? "merged"} ·{" "}
                    {formatDateTime(m.created_at)}
                  </p>
                </div>
                {m.eval && "field_f1" in m.eval && (
                  <span className="tabular text-sm">
                    Field F1 {(Number(m.eval.field_f1) * 100).toFixed(1)}%
                  </span>
                )}
                {m.is_active ? (
                  <StatusPill status="Active" tone="success" />
                ) : (
                  <Button variant="outline" className="h-11 sm:h-9" onClick={() => setConfirm(m)}>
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
