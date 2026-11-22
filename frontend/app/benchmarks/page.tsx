import type { Metadata } from "next";

import { BenchmarkResults } from "@/components/benchmarks/results";
import { SiteChrome } from "@/components/layout/site";
import { Badge, Callout, Section, TBody, TD, TH, THead, TR, Table } from "@/design-system";
import { hasBenchmarks } from "@/lib/benchmarks";
import ocrPilot from "@/lib/generated/ocr-pilot.json";
import { canonical } from "@/lib/site";

export const metadata: Metadata = {
  title: "Benchmark method",
  description:
    "How InvoiceLens compares frontier vision APIs, OCR plus an LLM, and a fine-tuned open model on Indian GST invoices, and which results exist so far.",
  alternates: { canonical: canonical("/benchmarks") },
};

const METRICS = [
  [
    "Field F1",
    "Per header field, after normalising formats (ISO dates, amounts to 2 decimals, GSTIN case, place of supply by state code).",
  ],
  [
    "Line-item F1",
    "Predicted and true rows are paired by description similarity and amount (Hungarian matching), then scored field by field.",
  ],
  [
    "Whole invoice right",
    "Both GSTINs, invoice number, date, taxable value, every tax total and the grand total all correct.",
  ],
  [
    "Valid first pass and after repair",
    "Share of extractions that pass every GST validator before and after the single repair attempt.",
  ],
  [
    "Cost per 1,000 invoices",
    "Token usage times the provider's list price, or GPU-hour price over measured throughput. Cold starts are reported separately.",
  ],
] as const;

const PROFILES = ["clean", "scan", "photocopy", "phone", "stained", "low_light"] as const;
const PROFILE_LABEL: Record<(typeof PROFILES)[number], string> = {
  clean: "Clean",
  scan: "Office scan",
  photocopy: "Photocopy",
  phone: "Phone photo",
  stained: "Stained",
  low_light: "Low light",
};

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const engines = [
  { name: "RapidOCR", r: ocrPilot.rapidocr },
  { name: "Tesseract", r: ocrPilot.tesseract },
];

export default function BenchmarksPage() {
  return (
    <SiteChrome>
      <header className="container-x pt-20 sm:pt-24">
        <div className="grid max-w-3xl gap-4">
          <span className="label">Benchmark method</span>
          <h1 className="text-[clamp(2rem,4.6vw,3.2rem)] leading-[1.05] font-medium tracking-[-0.04em] text-balance">
            Does a fine-tuned small vision model beat a frontier API on GST invoices?
          </h1>
          <p className="text-fg-2 text-[1.05rem] text-pretty">
            Every backend reads the same held-out invoices through the same pipeline, prompt,
            validators and repair loop. This page explains how that is measured. Only numbers from a
            recorded run appear here, each with where it came from.
          </p>
        </div>
      </header>

      {hasBenchmarks ? (
        <div className="container-x mt-12 grid gap-12">
          <BenchmarkResults />
        </div>
      ) : (
        <div className="container-x mt-12 max-w-3xl">
          <Callout tone="info" title="No benchmark results are published yet">
            The comparison needs paid API calls and a GPU training run, and none has been done.
            Results appear here only after <code className="text-[13px]">evals/run.py</code> has
            measured them; nothing on this page is estimated or typed in by hand.
          </Callout>
        </div>
      )}

      <Section
        id="ocr-pilot"
        label="The one measured result"
        title="OCR engine pilot"
        lede="Before building the OCR plus LLM backend, two OCR engines were compared on how many of the label values they read. An LLM can only extract what the OCR actually read."
      >
        <div className="grid gap-4">
          <Table className="table-fixed">
            <caption className="sr-only">
              OCR pilot: share of key label values found verbatim in the OCR text, by engine
            </caption>
            <THead>
              <TR>
                <TH className="whitespace-normal">Engine</TH>
                <TH className="text-right whitespace-normal">Documents</TH>
                <TH className="text-right whitespace-normal">Key values recovered</TH>
                <TH className="text-right whitespace-normal">Seconds per page</TH>
              </TR>
            </THead>
            <TBody>
              {engines.map(({ name, r }) => (
                <TR key={name}>
                  <TD className="text-fg font-medium">{name}</TD>
                  <TD className="tabular text-right">{r.docs}</TD>
                  <TD className="text-fg tabular text-right">{pct(r.key_value_recall)}</TD>
                  <TD className="tabular text-right">{r.seconds_per_page.toFixed(2)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Table className="table-fixed">
            <caption className="sr-only">Key values recovered by image degradation profile</caption>
            <THead>
              <TR>
                <TH className="whitespace-normal">Profile</TH>
                {engines.map((e) => (
                  <TH key={e.name} className="text-right whitespace-normal">
                    {e.name}
                  </TH>
                ))}
              </TR>
            </THead>
            <TBody>
              {PROFILES.map((p) => (
                <TR key={p}>
                  <TD>{PROFILE_LABEL[p]}</TD>
                  {engines.map((e) => (
                    <TD key={e.name} className="tabular text-right">
                      {pct(e.r.by_profile[p])}
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="border-line bg-bg-subtle text-fg-2 grid gap-2 rounded-lg border p-4 text-sm">
            <p className="text-fg flex flex-wrap items-center gap-2 font-medium">
              Provenance <Badge mono>Synthetic data</Badge> <Badge mono>Local CPU</Badge>
            </p>
            <p className="text-pretty">
              Produced by <code className="text-[13px]">evals/ocr_pilot.py --n 50</code> on 50
              synthetic invoices, run once on the developer&apos;s laptop CPU. Committed as{" "}
              <code className="text-[13px]">evals/results/ocr_pilot.json</code>. Metric: the share
              of key label values (GSTINs, invoice number, HSN codes, line taxable values, totals)
              that appear verbatim in the OCR text. Seconds per page depend on that machine and are
              not a production latency. RapidOCR was chosen for the OCR plus LLM backend.
            </p>
          </div>
        </div>
      </Section>

      <Section id="method" label="Method" title="How a run is measured">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="text-fg-2 grid content-start gap-4">
            <h3 className="text-[1.02rem] tracking-[-0.015em]">Test data</h3>
            <p className="text-pretty">
              Synthetic invoices rendered from 25 HTML templates that imitate real Indian invoices:
              Tally prints, NIC e-invoice printouts, thermal receipts, bilingual Hindi letterheads,
              pharma distributor bills. Twenty templates are used for training; five are held out
              entirely, so the unseen-template score measures generalisation, not memory.
            </p>
            <p className="text-pretty">
              Pages are degraded the way real ones are: office scans, photocopies, phone photos with
              perspective and shadows, coffee stains, low light. Labels are exact by construction,
              and every synthetic invoice passes the validators.
            </p>
            <p className="text-pretty">
              A separate set of real invoices, redacted before storage, is used only for testing,
              never for training. A CI check fails if any of them appears in a training manifest.
            </p>
          </div>
          <div className="grid content-start gap-4">
            <h3 className="text-[1.02rem] tracking-[-0.015em]">Metrics</h3>
            <dl className="hairline grid-cols-1">
              {METRICS.map(([term, def]) => (
                <div key={term} className="grid gap-1 p-4">
                  <dt className="text-fg font-medium">{term}</dt>
                  <dd className="text-fg-muted text-sm text-pretty">{def}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      <Section id="limits" label="Limits" title="What this cannot tell you">
        <ul className="text-fg-2 grid max-w-3xl list-disc gap-2 pl-5">
          <li>
            Synthetic templates are approximations; scores on real invoices are the number to trust.
          </li>
          <li>Handwritten-only bills, credit notes and export invoices are out of scope.</li>
          <li>
            The real test set is small, so differences of a few points between backends are within
            noise.
          </li>
          <li>
            GPU costs depend on the provider&apos;s price at run time and on batch size; both are
            recorded with each run.
          </li>
        </ul>
      </Section>
    </SiteChrome>
  );
}
