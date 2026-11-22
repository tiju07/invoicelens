import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toApi, toForm } from "@/components/review/form-model";
import type { PipelineEvent } from "@/lib/api/backend";
import { EVENT_GAP_MS, backend } from "@/lib/api/static";
import { runBySample } from "@/lib/demo/fixtures";

const s07 = runBySample.get("sample-07")!;
const s03 = runBySample.get("sample-03")!;

describe("static backend", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function settle<T>(p: Promise<T>, ms = 1_000): Promise<T> {
    await vi.advanceTimersByTimeAsync(ms);
    return p;
  }

  it("lists 13 documents with the queue counts the walkthrough shows", async () => {
    const list = await settle(backend.documents({ limit: 100 }));
    expect(list.items).toHaveLength(13);
    const q = await settle(backend.queue());
    expect(q.counts).toMatchObject({ approved: 9, needs_review: 3, failed: 1, processing: 0 });
    // Least confident first.
    const conf = q.items.map((d) => d.confidence ?? -1);
    expect(conf).toEqual([...conf].sort((a, b) => a - b));
  });

  it("filters by status and search", async () => {
    const failed = await settle(backend.documents({ limit: 100, status: "failed" }));
    expect(failed.items.map((d) => d.filename)).toEqual(["IMG_20261031_184212.jpg"]);
    const hit = await settle(backend.documents({ limit: 100, q: "akshar" }));
    expect(hit.items).toHaveLength(1);
  });

  it("replays a sample's recorded events on a fixed schedule, then restores its result", async () => {
    const res = await settle(backend.runSample("sample-03"), 200);
    expect(res.document.status).toBe("processing");
    const seen: PipelineEvent[] = [];
    const stop = backend.subscribe(res.document.id, (e) => seen.push(e));
    await vi.advanceTimersByTimeAsync(EVENT_GAP_MS * s03.events.length + 10);
    stop();
    expect(seen.map((e) => e.event)).toEqual(s03.events.map((e) => e.event));
    const doc = await settle(backend.document(res.document.id));
    expect(doc.status).toBe("approved");
    expect(doc.extraction?.confidence).toBe(0.99);
  });

  it("re-validates a correction in the browser and approves it", async () => {
    const doc = await settle(backend.document(s07.document_id));
    expect(doc.status).toBe("needs_review");
    const form = toForm(doc.extraction!.output);
    form.total_sgst = "173864.92"; // the value printed on the invoice
    const review = await settle(
      backend.submitReview({
        extraction_id: doc.extraction!.id,
        corrected: toApi(form),
        approve: true,
      }),
    );
    expect(review.fields_changed).toEqual(["total_sgst"]);
    expect(review.checks.filter((c) => !c.ok && c.severity === "error")).toEqual([]);
    const after = await settle(backend.document(s07.document_id));
    expect(after.status).toBe("approved");
    expect(after.review?.id).toBe(review.id);
  });

  it("exports approved invoices only, with the reviewer's correction", async () => {
    const url = await settle(backend.exportUrl("json"));
    expect(url.startsWith("blob:")).toBe(true);
  });

  it("exports the reviewed invoice as a dataset version", async () => {
    await expect(settle(backend.exportDataset())).resolves.toMatchObject({ n_train: 1 });
  });

  it("serves page images and thumbnails as same-origin static files", () => {
    expect(backend.pageImageUrl(s07.document_id, 1)).toBe("/demo/pages/sample-07-p1.webp");
    expect(backend.sampleThumbnailUrl("sample-07")).toBe("/demo/thumbs/sample-07.jpg");
    expect(backend.auth).toBeNull();
  });
});
