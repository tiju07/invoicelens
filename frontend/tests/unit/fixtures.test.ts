import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import raw from "@/fixtures/pipeline-runs.json";
import { fixtureSchema } from "@/fixtures/schema";
import ocrPilot from "@/lib/generated/ocr-pilot.json";

const root = join(__dirname, "..", "..");

describe("pipeline-runs.json", () => {
  const parsed = fixtureSchema.safeParse(raw);

  it("matches the fixture schema", () => {
    expect(parsed.error?.issues ?? []).toEqual([]);
  });

  it("has a page image and a thumbnail for every run", () => {
    for (const run of parsed.data?.runs ?? []) {
      expect(existsSync(join(root, "public/demo/thumbs", `${run.sample_id}.jpg`))).toBe(true);
      for (const p of run.pages)
        expect(
          existsSync(join(root, "public/demo/pages", `${run.sample_id}-p${p.page_no}.webp`)),
        ).toBe(true);
    }
  });

  it("ends every run with the status it was routed to", () => {
    for (const run of parsed.data?.runs ?? []) {
      const last = run.events.at(-1);
      expect(last?.event).toBe("routed");
      expect(last?.data.status).toBe(run.status);
    }
  });

  it("keeps the cases the walkthrough relies on", () => {
    const runs = new Map(parsed.data?.runs.map((r) => [r.sample_id, r]));
    // Scene 3: a misread grand total caught by arithmetic and the QR, fixed by the repair pass.
    const s03 = runs.get("sample-03");
    expect(s03?.status).toBe("approved");
    expect(s03?.extraction.first_pass_failed.map((c) => c.code).sort()).toEqual([
      "arith.grand_total",
      "qr.total",
    ]);
    // Scenes 4 and 5: SGST does not equal CGST on an intra-state invoice.
    const s07 = runs.get("sample-07");
    expect(s07?.status).toBe("needs_review");
    expect(s07?.extraction.checks.filter((c) => !c.ok).map((c) => c.code)).toContain(
      "tax.cgst_ne_sgst",
    );
    expect(s07?.extraction.output.total_sgst).toBe("173882.92");
    // Scene 6: the photocopy the offline backend does not recognise.
    const s05 = runs.get("sample-05");
    expect(s05?.extraction.output.line_items).toEqual([]);
  });
});

describe("OCR pilot copy", () => {
  it("is identical to the committed result in evals/results", () => {
    const source = JSON.parse(
      readFileSync(join(root, "..", "evals/results/ocr_pilot.json"), "utf8"),
    );
    expect(ocrPilot).toEqual(source);
  });
});
