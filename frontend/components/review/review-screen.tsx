"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Eye, Keyboard, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FormProvider, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { toast } from "sonner";

import { Confidence, StatusBadge } from "@/components/common/status";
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
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StageList } from "@/components/upload/stage-list";
import { api, unwrap } from "@/lib/api/client";
import type { DocumentDetail } from "@/lib/api/types";
import { formatMs, formatUSD } from "@/lib/format";
import { useMe } from "@/lib/hooks/use-me";
import { todayInIndia, validateInvoice, type MirrorCheck } from "@/lib/validation-mirror";

import { ChecksPanel } from "./checks-panel";
import { CompareDrawer } from "./compare-drawer";
import { flatten, formSchema, toApi, toForm, type FormInvoice } from "./form-model";
import { InvoiceForm } from "./invoice-form";
import { PageViewer } from "./page-viewer";
import { ReviewContext, type ReviewState } from "./review-context";
import { ShortcutsDialog } from "./shortcuts-dialog";

const BACKEND_LABEL: Record<string, string> = {
  anthropic_vlm: "Claude",
  azure_openai_vlm: "Azure OpenAI",
  ocr_llm: "OCR + LLM",
  vllm_vlm: "Fine-tuned VLM",
  fake: "Offline demo",
};

function useBreakpoint() {
  const [bp, setBp] = useState<"phone" | "tablet" | "desktop">("desktop");
  useEffect(() => {
    const mqDesk = window.matchMedia("(min-width: 1024px)");
    const mqTab = window.matchMedia("(min-width: 640px)");
    const update = () => setBp(mqDesk.matches ? "desktop" : mqTab.matches ? "tablet" : "phone");
    update();
    mqDesk.addEventListener("change", update);
    mqTab.addEventListener("change", update);
    return () => {
      mqDesk.removeEventListener("change", update);
      mqTab.removeEventListener("change", update);
    };
  }, []);
  return bp;
}

function collectShapeErrors(errors: FieldErrors<FormInvoice>): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const msg = (node as { message?: unknown }).message;
    if (typeof msg === "string") out.push(msg);
    for (const [k, v] of Object.entries(node))
      if (k !== "ref" && k !== "message" && k !== "type") walk(v);
  };
  walk(errors);
  return Array.from(new Set(out));
}

function Header({ doc, onShortcuts }: { doc: DocumentDetail; onShortcuts: () => void }) {
  const e = doc.extraction;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
      <Button asChild variant="ghost" size="icon-lg" aria-label="Back to the review queue">
        <Link href="/app/queue">
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold tracking-tight">{doc.filename}</h1>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
          {e && (
            <>
              <span>
                Read by {BACKEND_LABEL[e.backend] ?? e.backend} ({e.model_version})
              </span>
              <span>
                Confidence <Confidence value={e.confidence} />
              </span>
              <span className="num">{formatUSD(e.cost_usd)}</span>
              <span className="num">{formatMs(e.latency_ms)}</span>
              {e.repaired && <span>Repaired on second pass</span>}
            </>
          )}
        </p>
      </div>
      <StatusBadge status={doc.status} />
      <div className="flex gap-2">
        <CompareDrawer documentId={doc.id} />
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Keyboard shortcuts"
          onClick={onShortcuts}
        >
          <Keyboard aria-hidden />
        </Button>
      </div>
    </div>
  );
}

function ReviewForm({ doc }: { doc: DocumentDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const bp = useBreakpoint();
  const extraction = doc.extraction;
  // Review time for the audit trail; set after mount because render must stay pure.
  const startedAt = useRef(0);
  useEffect(() => {
    startedAt.current = Date.now();
  }, []);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(true);
  const readOnly = me.data?.role === "viewer";

  const initial = useMemo(
    () => toForm((doc.review?.corrected ?? extraction?.output ?? {}) as Record<string, unknown>),
    [doc.review, extraction],
  );
  const methods = useForm<FormInvoice>({
    resolver: zodResolver(formSchema),
    defaultValues: initial,
    mode: "onBlur",
  });
  const { control, formState, handleSubmit, reset } = methods;
  const values = useWatch({ control }) as FormInvoice;
  const deferred = useDeferredValue(values);

  // Live re-validation with the client mirror of the server's GST rules.
  const live: MirrorCheck[] = useMemo(() => validateInvoice(deferred, todayInIndia()), [deferred]);
  const issues = useMemo(() => {
    const map: Record<string, MirrorCheck[]> = {};
    for (const c of live) if (c.field) (map[c.field] ??= []).push(c);
    return map;
  }, [live]);
  const serverChecks = useMemo(
    () => doc.review?.checks ?? extraction?.checks ?? [],
    [doc.review, extraction],
  );
  const verified = useMemo(
    () => new Set(serverChecks.filter((c) => c.ok && c.field).map((c) => c.field as string)),
    [serverChecks],
  );
  const original = useMemo(
    () => flatten(toForm((extraction?.output ?? {}) as Record<string, unknown>)),
    [extraction],
  );
  const ctx: ReviewState = {
    issues,
    verified,
    meta: extraction?.field_meta ?? {},
    original,
    readOnly,
    serverChecks,
  };

  const queue = useQuery({
    queryKey: ["queue"],
    queryFn: async () => unwrap(await api.GET("/api/review/queue")),
  });
  const ids = queue.data?.items.map((i) => i.id) ?? [];
  const pos = ids.indexOf(doc.id);
  const nextId = pos >= 0 ? ids[pos + 1] : ids.find((id) => id !== doc.id);
  const prevId = pos > 0 ? ids[pos - 1] : undefined;

  const submit = useMutation({
    mutationFn: async ({ form, approve }: { form: FormInvoice; approve: boolean }) =>
      unwrap(
        await api.POST("/api/reviews", {
          body: {
            extraction_id: extraction?.id ?? "",
            corrected: toApi(form),
            approve,
            duration_s: (Date.now() - startedAt.current) / 1000,
          },
        }),
      ),
    // Optimistic: flip the status right away, roll back if the server says no.
    onMutate: async ({ approve }) => {
      await queryClient.cancelQueries({ queryKey: ["document", doc.id] });
      const previous = queryClient.getQueryData<DocumentDetail>(["document", doc.id]);
      if (previous && approve)
        queryClient.setQueryData(["document", doc.id], { ...previous, status: "approved" });
      return { previous };
    },
    onError: (e: Error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(["document", doc.id], context.previous);
      toast.error(e.message);
    },
    onSuccess: (review, { form, approve }) => {
      reset(form);
      toast.success(approve ? "Approved" : "Saved", {
        description: review.fields_changed.length
          ? `${review.fields_changed.length} field${review.fields_changed.length === 1 ? "" : "s"} corrected.`
          : undefined,
      });
      void queryClient.invalidateQueries({ queryKey: ["document", doc.id] });
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      if (approve && nextId) router.push(`/app/review/${nextId}`);
    },
  });

  const save = useCallback(
    (approve: boolean) =>
      handleSubmit(
        (form) => submit.mutate({ form, approve }),
        () => toast.error("Some fields need fixing before this can be saved."),
      )(),
    [handleSubmit, submit],
  );

  const go = useCallback(
    (id: string | undefined) => {
      if (!id) return;
      const href = `/app/review/${id}`;
      if (formState.isDirty) setPendingNav(href);
      else router.push(href);
    },
    [formState.isDirty, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest(
        "input, textarea, select, [contenteditable=true]",
      );
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !readOnly) {
        e.preventDefault();
        save(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && !readOnly) {
        e.preventDefault();
        save(false);
      } else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "j") go(nextId);
        else if (e.key === "k") go(prevId);
        else if (e.key === "?") setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, go, nextId, prevId, readOnly]);

  // Unsaved-changes guard for tab close / reload; in-app navigation goes through `go`.
  useEffect(() => {
    if (!formState.isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [formState.isDirty]);

  if (!extraction) return null;
  const shapeErrors = collectShapeErrors(formState.errors);
  const checks = (
    <ChecksPanel
      live={live}
      serverChecks={serverChecks}
      qrFound={extraction.qr_found}
      shapeErrors={shapeErrors}
    />
  );
  const viewer = <PageViewer documentId={doc.id} pages={doc.page_list} className="h-full" />;
  const actions = !readOnly && (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        className="min-h-11 flex-1 sm:flex-none"
        onClick={() => save(true)}
        disabled={submit.isPending}
      >
        <Check aria-hidden /> Approve
      </Button>
      <Button
        variant="outline"
        className="min-h-11"
        onClick={() => save(false)}
        disabled={submit.isPending || !formState.isDirty}
      >
        <Save aria-hidden /> Save
      </Button>
      <Button
        variant="ghost"
        className="min-h-11"
        onClick={() => go(prevId)}
        disabled={!prevId}
        aria-label="Previous document"
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button variant="ghost" className="min-h-11" onClick={() => go(nextId)} disabled={!nextId}>
        Next <ChevronRight aria-hidden />
      </Button>
    </div>
  );
  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
      aria-label="Extracted invoice fields"
      noValidate
    >
      <InvoiceForm />
    </form>
  );

  return (
    <ReviewContext value={ctx}>
      <FormProvider {...methods}>
        <div className={bp === "desktop" ? "flex h-full min-h-0 flex-col" : "flex flex-col"}>
          <Header doc={doc} onShortcuts={() => setShortcutsOpen(true)} />
          {bp === "desktop" ? (
            <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
              <ResizablePanel defaultSize="46" minSize="25" className="min-w-0 p-3">
                {viewer}
              </ResizablePanel>
              <ResizableHandle withHandle aria-label="Resize the page and form panels" />
              <ResizablePanel defaultSize="54" minSize="35" className="min-w-0">
                <div className="flex h-full min-h-0 flex-col">
                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    <div className="bg-card mb-6 rounded-lg border p-4">{checks}</div>
                    {form}
                  </div>
                  <div className="bg-card border-t p-3">{actions}</div>
                </div>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : bp === "tablet" ? (
            <div className="flex flex-col gap-4 p-4">
              <div className="bg-card sticky top-0 z-20 flex items-center justify-between rounded-lg border p-2">
                <span className="text-sm font-medium">Original invoice</span>
                <Button
                  variant="outline"
                  className="min-h-11"
                  aria-expanded={viewerOpen}
                  onClick={() => setViewerOpen((o) => !o)}
                >
                  <Eye aria-hidden /> {viewerOpen ? "Hide page" : "Show page"}
                </Button>
              </div>
              {viewerOpen && <div className="h-[55vh]">{viewer}</div>}
              <div className="bg-card rounded-lg border p-4">{checks}</div>
              {form}
              <div className="bg-card sticky bottom-0 z-20 border-t p-3">{actions}</div>
            </div>
          ) : (
            <Tabs defaultValue="fields" className="flex flex-1 flex-col gap-0">
              <TabsList className="m-3 grid grid-cols-3">
                <TabsTrigger value="invoice" className="min-h-10">
                  Invoice
                </TabsTrigger>
                <TabsTrigger value="fields" className="min-h-10">
                  Fields
                </TabsTrigger>
                <TabsTrigger value="checks" className="min-h-10">
                  Checks
                  {live.some((c) => c.severity === "error")
                    ? ` (${live.filter((c) => c.severity === "error").length})`
                    : ""}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="invoice" className="h-[70dvh] px-3">
                {viewer}
              </TabsContent>
              <TabsContent value="fields" className="px-3 pb-28">
                {form}
              </TabsContent>
              <TabsContent value="checks" className="px-3 pb-28">
                {checks}
              </TabsContent>
              <div className="bg-card fixed inset-x-0 bottom-0 z-30 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {actions}
              </div>
            </Tabs>
          )}
        </div>
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        <AlertDialog open={pendingNav !== null} onOpenChange={(o) => !o && setPendingNav(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>
                Your corrections to this invoice will be lost.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (pendingNav) router.push(pendingNav);
                  setPendingNav(null);
                }}
              >
                Discard changes
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </FormProvider>
    </ReviewContext>
  );
}

export function ReviewScreen({ documentId }: { documentId: string }) {
  const doc = useQuery({
    queryKey: ["document", documentId],
    queryFn: async () =>
      unwrap(
        await api.GET("/api/documents/{document_id}", {
          params: { path: { document_id: documentId } },
        }),
      ),
    refetchInterval: (q) =>
      q.state.data && ["queued", "processing"].includes(q.state.data.status) ? 3000 : false,
  });

  if (doc.isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading the document"
        className="grid gap-4 p-4 lg:grid-cols-2"
      >
        <Skeleton className="h-[70vh]" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (doc.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6">
        <p>{doc.error.message}</p>
        <Button variant="outline" onClick={() => void doc.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  const d = doc.data;
  if (!d.extraction) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 p-6">
        <h1 className="text-lg font-semibold">{d.filename}</h1>
        {d.status === "failed" ? (
          <p role="alert">
            This document couldn&apos;t be processed. Upload it again, or try a clearer scan.
          </p>
        ) : (
          <StageList documentId={d.id} />
        )}
      </div>
    );
  }
  // Remount the form when the underlying extraction or review changes.
  return <ReviewForm key={`${d.extraction.id}-${d.review?.id ?? "none"}`} doc={d} />;
}
