import type { Metadata } from "next";
import {
  ArrowUpRight,
  Boxes,
  FileCheck2,
  FileSearch,
  GitCompare,
  ListChecks,
  RefreshCcw,
  Route,
  ScanLine,
  ShieldCheck,
  Upload,
  Wrench,
} from "lucide-react";

import { SiteChrome } from "@/components/layout/site";
import { ArchitectureDiagram } from "@/components/marketing/architecture";
import { WalkthroughLazy } from "@/components/walkthrough/lazy";
import {
  ABOUT_ME_URL,
  Badge,
  CtaBand,
  Faq,
  FeatureGrid,
  Hero,
  LinkButton,
  Section,
  StackMarquee,
} from "@/design-system";
import { IS_STATIC } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const EXPLORE = IS_STATIC ? "/app/documents/" : "/app";

const STACK = [
  "Next.js",
  "React",
  "TypeScript",
  "Tailwind CSS",
  "FastAPI",
  "Pydantic",
  "PostgreSQL",
  "Redis and arq",
  "SeaweedFS",
  "Caddy",
  "RapidOCR",
  "Claude API",
  "Azure OpenAI",
  "vLLM",
  "Qwen3.5-2B with LoRA",
  "MLflow",
  "OpenTelemetry",
  "Docker",
  "Playwright",
];

const STEPS = [
  {
    icon: <Upload />,
    title: "Send an invoice",
    body: "A PDF, an office scan or a phone photo. Pages are rendered and straightened before anything reads them.",
  },
  {
    icon: <ScanLine />,
    title: "Read it into a GST schema",
    body: "A model fills a typed schema: parties and GSTINs, place of supply, line items, tax totals. The e-invoice QR code is decoded too.",
  },
  {
    icon: <ShieldCheck />,
    title: "Check it without a model",
    body: "Deterministic rules check GSTIN checksums, tax logic, arithmetic and the QR. Failures go back to the model once.",
  },
  {
    icon: <Route />,
    title: "Approve or ask a person",
    body: "Clean, confident invoices are approved on their own. The rest wait in a review queue, least confident first.",
  },
];

const FEATURES = [
  {
    icon: <FileCheck2 />,
    title: "Schema-locked output",
    body: "Every invoice comes out in the same typed shape, as JSON or one CSV row per line item, ready for an accounting system.",
    tag: "Pydantic",
  },
  {
    icon: <ShieldCheck />,
    title: "Rule checks, not vibes",
    body: "GSTIN checksum and state code, intra- versus inter-state tax, arithmetic within one rupee, HSN, dates and IRN format.",
    tag: "Validators",
  },
  {
    icon: <Wrench />,
    title: "One repair pass",
    body: "Failed checks go back to the model with the reasons. The second answer is kept only if it has fewer errors.",
    tag: "Repair",
  },
  {
    icon: <ListChecks />,
    title: "A review screen built for speed",
    body: "The page beside the form, flagged fields first, the same rules re-run as you type, and keyboard shortcuts for the queue.",
    tag: "Review",
  },
  {
    icon: <GitCompare />,
    title: "Swappable backends",
    body: "Claude, Azure OpenAI, OCR plus an LLM, a fine-tuned open model, or a free offline one, all behind one interface.",
    tag: "Backends",
  },
  {
    icon: <RefreshCcw />,
    title: "Corrections become training data",
    body: "Approved corrections are exported as gold labels for the next fine-tune. Demo uploads are never used.",
    tag: "Flywheel",
  },
];

const DECISIONS = [
  {
    icon: <ShieldCheck />,
    title: "Rules decide, models propose",
    body: "A model only drafts values. Whether an invoice is approved depends on deterministic checks and a confidence score, so a confident wrong answer cannot slip through on its own.",
  },
  {
    icon: <Wrench />,
    title: "Repair once, then stop",
    body: "One retry with the failing checks fixes most misreads. A second retry costs money and rarely helps, so anything still wrong goes to a person.",
  },
  {
    icon: <Boxes />,
    title: "One interface for every backend",
    body: "The pipeline, prompt, validators and repair loop are shared, so a frontier API and a small fine-tuned model can be compared on equal terms.",
  },
  {
    icon: <FileSearch />,
    title: "Measure before claiming",
    body: "A benchmark harness scores every backend on held-out invoices. Until a paid run happens, no accuracy or cost number is published.",
  },
];

const FAQ = [
  {
    q: "Is this real?",
    a: "The product is real: a full-stack app with a FastAPI backend, workers, a model pipeline and a review UI. This public site is a static demo of it. The walkthrough and the Explore workspace replay the real pipeline's recorded output on synthetic invoices, in your browser.",
  },
  {
    q: "Can I use it?",
    a: "Not as a hosted service. Sign-ups are closed, and the Explore workspace is a read-only sandbox: you can process samples, correct and approve invoices and export them, but nothing is saved and a reload resets it.",
  },
  {
    q: "What does it cost to run?",
    a: "This demo costs nothing to run: it is static files with no backend. The full system costs whatever its model backend costs per page; that is what the benchmark is designed to measure, and no paid run has been done yet.",
  },
  {
    q: "Are there accuracy numbers?",
    a: "Not yet. The only measured result is a small OCR engine pilot on 50 synthetic invoices, shown with its provenance on the benchmark page. Accuracy and cost per invoice appear only after a recorded run.",
  },
  {
    q: "Are these real invoices?",
    a: "No. Every company, GSTIN and amount is synthetic, generated from templates that imitate real Indian invoices, and marked with a Synthetic badge.",
  },
  {
    q: "Who built it?",
    a: "Tiju Lukose, as a portfolio project. The About me link has more about the work and how to get in touch.",
  },
];

export default function LandingPage() {
  return (
    <SiteChrome>
      {/* lcp-now: paint the headline and lede at once instead of rising in (see globals.css). */}
      <div className="lcp-now">
        <Hero
          eyebrow={
            <Badge tone="accent" dot>
              Interactive demo, simulated data
            </Badge>
          }
          title="GST invoices in. Checked, schema-locked JSON out."
          lede="InvoiceLens reads Indian GST invoices from PDFs, scans and phone photos, checks every number against GST rules, and sends only the doubtful ones to a person."
          actions={
            <>
              <LinkButton href="#demo" size="lg">
                Watch the walkthrough
              </LinkButton>
              <LinkButton href={EXPLORE} variant="outline" size="lg">
                Explore the app
              </LinkButton>
            </>
          }
        >
          <div id="demo" className="scroll-mt-20">
            <WalkthroughLazy />
          </div>
        </Hero>
      </div>

      <StackMarquee items={STACK} label="Designed around" />

      <Section
        id="how-it-works"
        label="How it works"
        title="From a photo of an invoice to data you can book"
        lede="Four steps, and only the last one ever needs a person."
      >
        <FeatureGrid items={STEPS} columns={4} />
      </Section>

      <Section
        id="features"
        label="What it does"
        title="Built for the invoices people actually send"
        lede="Tally prints, signed e-invoices, coffee-stained photocopies and phone photos in bad light."
      >
        <FeatureGrid items={FEATURES} columns={3} />
      </Section>

      <Section
        id="under-the-hood"
        label="Under the hood"
        title="How the full system is designed"
        lede="The public demo runs on simulated data. This is the architecture of the real product it replays."
      >
        <div className="grid gap-8">
          <ArchitectureDiagram />
          <FeatureGrid items={DECISIONS} columns={2} />
        </div>
      </Section>

      <Section id="faq" label="FAQ" title="Questions, answered plainly">
        <Faq items={FAQ} />
      </Section>

      <CtaBand
        title="Built by Tiju Lukose"
        body="InvoiceLens is one of a set of portfolio projects. The About me page has the others and how to get in touch."
        actions={
          <>
            <LinkButton
              href={ABOUT_ME_URL}
              trailing={<ArrowUpRight className="size-4" aria-hidden />}
            >
              About me
            </LinkButton>
            <LinkButton href={EXPLORE} variant="outline">
              Explore the app
            </LinkButton>
          </>
        }
      />
    </SiteChrome>
  );
}
