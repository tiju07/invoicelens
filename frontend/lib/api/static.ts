/**
 * Static demo backend: the same `Backend` interface as the live API, served from the recorded
 * pipeline runs with an in-memory store. Nothing is sent anywhere and nothing persists; a reload
 * resets the workspace. Every action resolves after a short, fixed delay so the UI shows its
 * loading states, and none of them can fail because a server is missing.
 */
import { flatten, sameValue } from "@/components/review/form-model";
import * as fx from "@/lib/demo/fixtures";
import { todayInIndia, validateInvoice, type InvoiceLike } from "@/lib/validation-mirror";

import { ApiError, type Backend, type PipelineEvent } from "./backend";
import type { Check, DatasetOut, DocumentDetail, ReviewOut } from "./types";

/** Gap between replayed pipeline events. Fixed, so the demo and its tests are deterministic. */
export const EVENT_GAP_MS = 600;
const READ_MS = 160;
const WRITE_MS = 900;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Replay = { emitted: PipelineEvent[]; listeners: Set<(e: PipelineEvent) => void> };

type Store = {
  fx: typeof fx;
  docs: Map<string, DocumentDetail>;
  datasets: DatasetOut[];
  replays: Map<string, Replay>;
};

// One store per page load; a reload resets the workspace.
const store: Store = {
  fx,
  docs: new Map(fx.initialDocuments().map((d) => [d.id, d])),
  datasets: [],
  replays: new Map(),
};
const load = async (): Promise<Store> => store;

async function read<T>(fn: (s: Store) => T, ms = READ_MS): Promise<T> {
  const s = await load();
  await wait(ms);
  return structuredClone(fn(s));
}

function getDoc(s: Store, id: string): DocumentDetail {
  const d = s.docs.get(id);
  if (!d) throw new ApiError(404, "Document not found");
  return d;
}

function newestFirst(s: Store): DocumentDetail[] {
  return [...s.docs.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function matches(d: DocumentDetail, q: string): boolean {
  const needle = q.toLowerCase();
  return [d.filename, d.supplier_name, d.invoice_number].some((v) =>
    v?.toLowerCase().includes(needle),
  );
}

/** Replays the run's recorded events on a fixed schedule, then restores the recorded result. */
function startReplay(s: Store, docId: string) {
  const run = s.fx.runByDocument.get(docId);
  if (!run) return;
  const replay: Replay = { emitted: [], listeners: new Set() };
  s.replays.set(docId, replay);
  run.events.forEach((e, i) => {
    setTimeout(
      () => {
        const event: PipelineEvent = { event: e.event, data: { ...e.data } };
        replay.emitted.push(event);
        if (i === run.events.length - 1) {
          const fresh = s.fx.initialDocuments().find((d) => d.id === docId);
          const current = s.docs.get(docId);
          if (fresh && current) s.docs.set(docId, { ...fresh, created_at: current.created_at });
          s.replays.delete(docId);
        }
        for (const fn of replay.listeners) fn(event);
      },
      (i + 1) * EVENT_GAP_MS,
    );
  });
}

function reviewChecks(corrected: InvoiceLike, original: Check[]): Check[] {
  const failed = validateInvoice(corrected, todayInIndia());
  const failedCodes = new Set(failed.map((c) => `${c.code}:${c.field ?? ""}`));
  const passing = original
    .filter((c) => c.ok && !failedCodes.has(`${c.code}:${c.field ?? ""}`))
    .map((c) => ({ ...c }));
  return [
    ...failed.map((c) => ({ ...c, ok: false })),
    ...passing,
    // Checks that failed before and now pass.
    ...original
      .filter((c) => !c.ok && !failedCodes.has(`${c.code}:${c.field ?? ""}`))
      .map((c) => ({ ...c, ok: true })),
  ];
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Column order of the API's CSV export (backend/app/api/exports.py). */
const CSV_COLUMNS = [
  "invoice_number",
  "invoice_date",
  "supplier_name",
  "supplier_gstin",
  "buyer_name",
  "buyer_gstin",
  "place_of_supply",
  "reverse_charge",
  "irn",
  "line_no",
  "description",
  "hsn_sac",
  "quantity",
  "unit",
  "rate",
  "discount",
  "taxable_value",
  "gst_rate",
  "cgst",
  "sgst",
  "igst",
  "cess",
  "total_taxable",
  "total_cgst",
  "total_sgst",
  "total_igst",
  "total_cess",
  "round_off",
  "grand_total",
];

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const DEMO_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "explore@invoicelens.example",
  role: "owner",
  is_demo: true,
} as const;

export const backend: Backend = {
  mode: "static",
  auth: null,

  fixedUser: DEMO_USER,
  me: async () => DEMO_USER,
  limits: async () => ({
    max_upload_mb: 10,
    max_pages: 5,
    budget_exhausted: false,
    default_backend: "fake",
    backends: [{ name: "fake", available: true, reason: null }],
  }),

  documents: ({ status, q }) =>
    read((s) => ({
      items: newestFirst(s)
        .filter((d) => (!status || d.status === status) && (!q || matches(d, q)))
        .map(s.fx.summaryOf),
      next_cursor: null,
    })),
  document: (id) => read((s) => getDoc(s, id)),
  extractions: (id) =>
    read((s) => {
      const e = getDoc(s, id).extraction;
      return e ? [e] : [];
    }),
  extract: async () => {
    throw new ApiError(400, "The static demo has one backend: the offline one.");
  },
  upload: async () => {
    throw new ApiError(400, "Uploads are turned off in the static demo. Try a sample instead.");
  },
  // Same rules as the API: approved documents only, the reviewer's correction when there is one.
  async exportUrl(format) {
    const s = await load();
    await wait(READ_MS);
    const invoices = newestFirst(s)
      .filter((d) => d.status === "approved")
      .map((d) => d.review?.corrected ?? d.extraction?.output)
      .filter((inv) => inv !== undefined);
    let body: string;
    if (format === "json") body = JSON.stringify(invoices, null, 2);
    else {
      const lines = [CSV_COLUMNS.join(",")];
      for (const inv of invoices) {
        const head = {
          invoice_number: inv.invoice_number,
          invoice_date: inv.invoice_date,
          supplier_name: inv.supplier.name,
          supplier_gstin: inv.supplier.gstin,
          buyer_name: inv.buyer.name,
          buyer_gstin: inv.buyer.gstin,
          place_of_supply: inv.place_of_supply,
          reverse_charge: inv.reverse_charge,
          irn: inv.irn,
          total_taxable: inv.total_taxable,
          total_cgst: inv.total_cgst,
          total_sgst: inv.total_sgst,
          total_igst: inv.total_igst,
          total_cess: inv.total_cess,
          round_off: inv.round_off,
          grand_total: inv.grand_total,
        };
        inv.line_items.forEach((li, i) => {
          const row: Record<string, unknown> = { ...head, line_no: i + 1, ...li };
          lines.push(CSV_COLUMNS.map((c) => csvCell(row[c])).join(","));
        });
      }
      body = lines.join("\n") + "\n";
    }
    const type = format === "json" ? "application/json" : "text/csv";
    return URL.createObjectURL(new Blob([body], { type }));
  },

  queue: () =>
    read((s) => {
      const all = [...s.docs.values()];
      const count = (st: DocumentDetail["status"]) => all.filter((d) => d.status === st).length;
      return {
        counts: {
          queued: count("queued"),
          processing: count("processing"),
          needs_review: count("needs_review"),
          approved: count("approved"),
          failed: count("failed"),
        },
        items: all
          .filter((d) => d.status === "needs_review")
          .sort((a, b) => (a.confidence ?? -1) - (b.confidence ?? -1))
          .map(s.fx.summaryOf),
      };
    }),

  async submitReview(body) {
    const s = await load();
    await wait(WRITE_MS);
    const doc = [...s.docs.values()].find((d) => d.extraction?.id === body.extraction_id);
    if (!doc?.extraction) throw new ApiError(404, "Extraction not found");
    const before = flatten(doc.extraction.output);
    const after = flatten(body.corrected);
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((k) => !sameValue(before[k] ?? "", after[k] ?? ""))
      .sort();
    const checks = reviewChecks(body.corrected as InvoiceLike, doc.extraction.checks);
    const review: ReviewOut = {
      id: `${doc.extraction.id.slice(0, -4)}r${String(Date.now() % 1000).padStart(3, "0")}`,
      extraction_id: body.extraction_id,
      corrected: body.corrected as ReviewOut["corrected"],
      fields_changed: changed,
      checks,
      approved: body.approve ?? false,
      created_at: new Date().toISOString(),
    };
    s.docs.set(doc.id, {
      ...doc,
      review,
      status: review.approved ? "approved" : "needs_review",
      error_count: s.fx.errorCount(checks),
      grand_total: review.corrected.grand_total,
      invoice_number: review.corrected.invoice_number,
      invoice_date: review.corrected.invoice_date,
      supplier_name: review.corrected.supplier.name,
    });
    return structuredClone(review);
  },

  samples: () => read((s) => s.fx.samples),
  async runSample(id) {
    const s = await load();
    await wait(READ_MS);
    const run = s.fx.runBySample.get(id);
    if (!run) throw new ApiError(404, "Sample not found");
    const doc = getDoc(s, run.document_id);
    const processing: DocumentDetail = {
      ...doc,
      status: "processing",
      created_at: new Date().toISOString(),
      extraction: null,
      review: null,
      confidence: null,
      error_count: null,
      grand_total: null,
      invoice_date: null,
      invoice_number: null,
      supplier_name: null,
    };
    s.docs.set(doc.id, processing);
    startReplay(s, doc.id);
    return { document: s.fx.summaryOf(processing), duplicate: false };
  },

  datasets: () => read((s) => s.datasets),
  async exportDataset() {
    const s = await load();
    await wait(WRITE_MS);
    const reviewed = [...s.docs.values()].filter(
      (d) => d.status === "approved" && d.review?.approved,
    );
    if (reviewed.length === 0)
      throw new ApiError(
        409,
        "No approved, human-reviewed documents yet. Correct and approve an invoice in the review queue first.",
      );
    const lines = reviewed.map((d) =>
      JSON.stringify({ id: d.id, source: "human_reviewed", label: d.review?.corrected }),
    );
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const dataset: DatasetOut = {
      id: crypto.randomUUID(),
      name: `flywheel-${stamp}`,
      n_train: lines.length,
      n_val: 0,
      n_test: 0,
      manifest_sha: await sha256(lines.join("\n") + "\n"),
      source_breakdown: { human_reviewed: lines.length },
      created_at: now.toISOString(),
    };
    s.datasets.unshift(dataset);
    return structuredClone(dataset);
  },
  models: async () => [],
  activateModel: async () => {
    throw new ApiError(404, "Model not found");
  },

  subscribe(documentId, onEvent) {
    let active = true;
    const emit = (e: PipelineEvent) => {
      if (active) onEvent(e);
    };
    void load().then((s) => {
      if (!active) return;
      const replay = s.replays.get(documentId);
      if (replay) {
        replay.emitted.forEach(emit);
        replay.listeners.add(emit);
        return;
      }
      const doc = s.docs.get(documentId);
      if (!doc) return;
      if (doc.status === "failed") {
        emit({ event: "stage", data: { stage: "rendering" } });
        emit({ event: "error", data: { message: s.fx.FAILED_DOCUMENT.message } });
      } else {
        emit({ event: "routed", data: { status: doc.status } });
      }
    });
    return () => {
      active = false;
      void load().then((s) => s.replays.get(documentId)?.listeners.delete(emit));
    };
  },

  pageImageUrl(documentId, n) {
    const run = fx.runByDocument.get(documentId);
    return run ? fx.pageUrl(run.sample_id, n) : "";
  },
  sampleThumbnailUrl: (id) => fx.thumbUrl(id),
};
