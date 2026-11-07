import type { Metadata } from "next";
import Link from "next/link";

import { Tick } from "@/components/common/status";
import { DemoButton } from "@/components/marketing/demo-button";
import { HeroVisual } from "@/components/marketing/hero-visual";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { Button } from "@/components/ui/button";
import { benchmarks, hasBenchmarks } from "@/lib/benchmarks";
import { PRODUCT_NAME } from "@/lib/brand";
import { formatPercent, formatUSD } from "@/lib/format";

export const metadata: Metadata = {
  title: { absolute: `${PRODUCT_NAME}: checked JSON from Indian GST invoices` },
  description:
    "Upload GST invoices as PDFs, scans or phone photos. Every GSTIN, tax split and total is checked, and only the doubtful ones reach a person.",
  openGraph: {
    title: `${PRODUCT_NAME}: checked JSON from Indian GST invoices`,
    description:
      "Extraction, GST validation, a repair loop and human review, with an open benchmark.",
    images: [{ url: "/hero-invoice.webp", width: 1818, height: 1469 }],
    type: "website",
  },
};

const STEPS = [
  [
    "Extract",
    "A vision model reads every page, including scans and phone photos, into a fixed GST schema.",
  ],
  [
    "Validate",
    "Deterministic rules check GSTIN checksums, state codes, CGST/SGST against IGST, every sum and the signed e-invoice QR.",
  ],
  [
    "Repair",
    "If a check fails, the model gets one more look, told exactly which values don't add up.",
  ],
  [
    "Review",
    "Anything still doubtful goes to a reviewer, with the page and the failed checks side by side.",
  ],
  ["Learn", "Every correction becomes a training label for the next fine-tuned model."],
] as const;

const CHECKS = [
  "GSTIN format and mod-36 check character",
  "State codes from the official GST master",
  "CGST + SGST within a state, IGST across states",
  "Line arithmetic, sums and grand total to ±₹1",
  "HSN and SAC code format",
  "Invoice dates inside the GST era",
  "Signed e-invoice QR against the extracted fields",
];

const STACK = [
  "Next.js",
  "FastAPI",
  "Postgres",
  "Redis workers",
  "Claude vision",
  "Fine-tuned open VLM on vLLM",
  "OpenTelemetry",
];

export default function LandingPage() {
  const best = hasBenchmarks ? benchmarks.backends : [];
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-8 pb-20 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:pt-16">
          <div className="flex flex-col gap-6">
            <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem]">
              GST invoices in. Checked, ledger-ready data out.
            </h1>
            <p className="text-muted-foreground max-w-[46ch] text-lg leading-relaxed">
              {PRODUCT_NAME} reads Indian tax invoices from PDFs, scans and phone photos, checks
              every GSTIN, tax split and total against GST rules, and sends only the doubtful ones
              to a person.
            </p>
            <div className="flex flex-wrap gap-3">
              <DemoButton>Try with a sample invoice</DemoButton>
              <Button asChild size="lg" variant="outline" className="min-h-12 px-5 text-base">
                <Link href="/benchmarks">See the benchmark</Link>
              </Button>
            </div>
            <p className="text-muted-foreground text-sm">
              No sign-up. The demo uses synthetic invoices and is deleted after an hour.
            </p>
          </div>
          <HeroVisual />
        </section>

        <section aria-labelledby="how" className="bg-card border-y">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="how" className="text-2xl font-semibold tracking-tight">
              How an invoice gets through
            </h2>
            <ol className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map(([name, text], i) => (
                <li key={name} className="flex flex-col gap-2">
                  <span className="text-primary num text-sm font-semibold">Step {i + 1}</span>
                  <h3 className="font-semibold">{name}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          aria-labelledby="checks"
          className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2"
        >
          <div>
            <h2 id="checks" className="text-2xl font-semibold tracking-tight">
              Models misread. The rules don&apos;t.
            </h2>
            <p className="text-muted-foreground mt-3 max-w-[52ch] leading-relaxed">
              A single wrong digit in a GSTIN or a total can break an input-tax-credit claim. Every
              extraction runs through rules that never guess. They flag problems and never change a
              number on their own.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {CHECKS.map((c) => (
              <li key={c} className="flex items-start gap-3">
                <Tick className="mt-0.5 size-5" title="" />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </section>

        {best.length > 0 && (
          <section aria-labelledby="bench" className="bg-card border-y">
            <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
              <h2 id="bench" className="text-2xl font-semibold tracking-tight">
                Measured, not claimed
              </h2>
              <p className="text-muted-foreground mt-2 max-w-prose">
                Every backend on the same held-out invoices. Full method and the cases where each
                one loses are on the benchmark page.
              </p>
              <div className="relative mt-6 overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <caption className="sr-only">Benchmark summary</caption>
                  <thead className="text-muted-foreground border-b text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Backend
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Field F1
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Whole invoice right
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Cost per 1,000
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {best.map((b) => (
                      <tr key={b.name} className="border-b last:border-0">
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          {b.label}
                        </th>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(b.overall.field_f1, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatPercent(b.overall.doc_exact_match, 1)}
                        </td>
                        <td className="num px-3 py-2 text-right">
                          {formatUSD(b.overall.cost_per_1k_usd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button asChild variant="outline" className="mt-6 min-h-11">
                <Link href="/benchmarks">Read the full benchmark</Link>
              </Button>
            </div>
          </section>
        )}

        <section aria-labelledby="stack" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="stack" className="text-2xl font-semibold tracking-tight">
            Built with
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {STACK.map((s) => (
              <li key={s} className="bg-muted rounded-md px-3 py-1.5 text-sm">
                {s}
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <DemoButton>Try with a sample invoice</DemoButton>
            <a
              href="https://github.com/tiju07/Invoice-Extraction-Bot"
              className="font-medium underline underline-offset-4"
            >
              Read the source
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
