import type { Metadata } from "next";
import Link from "next/link";

import { LazyCharts } from "@/components/benchmarks/charts-lazy";
import { FieldHeatmap } from "@/components/benchmarks/field-heatmap";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { benchmarks, hasBenchmarks } from "@/lib/benchmarks";
import { formatMs, formatPercent, formatUSD } from "@/lib/format";

export const metadata: Metadata = {
  title: "Benchmark",
  description:
    "Frontier vision APIs, OCR plus an LLM, and a fine-tuned open VLM, compared on Indian GST invoices: accuracy, cost per 1,000 invoices and latency.",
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
    "Valid first pass / after repair",
    "Share of extractions that pass every GST validator before and after the single repair attempt.",
  ],
  [
    "Cost per 1,000",
    "API list prices from the provider's pricing page, or GPU-hour price over measured throughput (cold starts reported separately).",
  ],
] as const;

export default function BenchmarksPage() {
  const b = benchmarks.backends;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main
        id="main"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 pt-6 pb-16 sm:px-6"
      >
        <header className="flex max-w-3xl flex-col gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Does a fine-tuned small vision model beat a frontier API on GST invoices?
          </h1>
          <p className="text-muted-foreground text-lg leading-relaxed">
            Every backend reads the same held-out invoices through the same pipeline, prompt,
            validators and repair loop. Only measured numbers appear here.
          </p>
        </header>

        {hasBenchmarks ? (
          <>
            <section aria-labelledby="overall" className="flex flex-col gap-4">
              <h2 id="overall" className="text-xl font-semibold">
                Results
              </h2>
              <div className="bg-card relative overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <caption className="sr-only">Overall results by backend</caption>
                  <thead className="text-muted-foreground border-b text-left">
                    <tr>
                      {[
                        "Backend",
                        "Field F1",
                        "Line-item F1",
                        "Whole invoice right",
                        "Valid after repair",
                        "$ per 1k",
                        "p50",
                        "p95",
                      ].map((h, i) => (
                        <th
                          key={h}
                          scope="col"
                          className={`px-3 py-2 font-medium ${i ? "text-right" : ""}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.map((x) => (
                      <tr key={x.name} className="border-b last:border-0">
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          {x.label}
                          {x.model && (
                            <span className="text-muted-foreground block text-xs font-normal">
                              {x.model}
                            </span>
                          )}
                        </th>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(x.overall.field_f1, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(x.overall.line_item_f1, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(x.overall.doc_exact_match, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(x.overall.final_valid, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatUSD(x.overall.cost_per_1k_usd)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatMs(x.overall.latency_p50_ms)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatMs(x.overall.latency_p95_ms)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <LazyCharts data={benchmarks} />
            </section>
            <section aria-labelledby="fields" className="flex flex-col gap-4">
              <h2 id="fields" className="text-xl font-semibold">
                Field by field
              </h2>
              <FieldHeatmap backends={b} />
            </section>
            <section aria-labelledby="loses" className="flex flex-col gap-3">
              <h2 id="loses" className="text-xl font-semibold">
                Where each backend loses
              </h2>
              <ul className="flex flex-col gap-2">
                {b.map((x) => (
                  <li key={x.name}>
                    <span className="font-medium">{x.label}:</span>{" "}
                    {x.top_errors.length
                      ? x.top_errors
                          .slice(0, 4)
                          .map(([f, n]) => `${f} (${n} wrong)`)
                          .join(", ")
                      : "no field errors in this run"}
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : (
          <section
            aria-labelledby="pending"
            className="bg-card flex max-w-3xl flex-col gap-2 rounded-lg border p-6"
          >
            <h2 id="pending" className="text-lg font-semibold">
              No published runs yet
            </h2>
            <p className="text-muted-foreground leading-relaxed">
              Results appear here once a benchmark run has been measured with{" "}
              <code className="font-mono text-sm">evals/run.py</code>. Nothing on this page is
              estimated or filled in by hand. Meanwhile, you can{" "}
              <Link href="/" className="text-primary underline underline-offset-4">
                try the pipeline on a sample invoice
              </Link>
              .
            </p>
          </section>
        )}

        <section aria-labelledby="method" className="grid gap-8 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h2 id="method" className="text-xl font-semibold">
              Test data
            </h2>
            <p className="leading-relaxed">
              Synthetic invoices rendered from 25 HTML templates that imitate real Indian invoices:
              Tally prints, NIC e-invoice printouts, thermal receipts, bilingual Hindi letterheads,
              pharma distributor bills. Twenty templates are used for training; five are held out
              entirely, so the unseen-template score measures generalisation, not memory.
            </p>
            <p className="leading-relaxed">
              Pages are degraded the way real ones are: office scans, photocopies, phone photos with
              perspective and shadows, coffee stains, low light. Labels are exact by construction,
              and every synthetic invoice passes the validators.
            </p>
            <p className="leading-relaxed">
              A separate set of real invoices, redacted before storage, is used only for testing,
              never for training. A CI check fails if any of them appears in a training manifest.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">Metrics</h2>
            <dl className="flex flex-col gap-3">
              {METRICS.map(([term, def]) => (
                <div key={term}>
                  <dt className="font-medium">{term}</dt>
                  <dd className="text-muted-foreground text-sm leading-relaxed">{def}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section aria-labelledby="limits" className="flex max-w-3xl flex-col gap-3">
          <h2 id="limits" className="text-xl font-semibold">
            Limitations
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 leading-relaxed">
            <li>
              Synthetic templates are approximations; scores on real invoices are the number to
              trust.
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
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
