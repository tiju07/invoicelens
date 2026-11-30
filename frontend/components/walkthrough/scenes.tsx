"use client";

/*
 * The landing page walkthrough: seven scenes from docs/WALKTHROUGH.md. Every scene is a pure
 * function of `t` (ms since the scene started) and `compact` (phone layout). Data comes from the
 * recorded pipeline runs in fixtures/pipeline-runs.json through lib/demo/fixtures.ts, the same
 * source as the Explore workspace.
 *
 * Coordinates: the window content is 1120 x 640 (desktop) or 420 x 660 (compact). The app shell's
 * main area starts at (217, 49) on desktop (216 px sidebar, 48 px top bar, 1 px borders) and at
 * (0, 49) in compact mode. Scene blocks are positioned absolutely inside main, so every cursor
 * target is main origin + block position. Checked against screenshots.
 */
import {
  Download,
  FileStack,
  ListChecks,
  Maximize,
  Plus,
  RotateCw,
  Upload,
  Boxes,
  ZoomIn,
  ZoomOut,
  CircleCheck,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
  Confidence,
  SeverityIcon,
  StatusBadge,
  SyntheticBadge,
  Tick,
} from "@/components/common/status";
import { describe } from "@/components/upload/describe";
import {
  AppShell,
  Appear,
  Badge,
  Breadcrumb,
  Cursor,
  Ring,
  Stream,
  Typing,
  cn,
  count,
  type NavItem,
  type WalkthroughScene,
} from "@/design-system";
import type { DocumentSummary } from "@/lib/api/types";
import { initialDocuments, pageUrl, runBySample, summaryOf, thumbUrl } from "@/lib/demo/fixtures";
import { formatDate, formatINR } from "@/lib/format";

/* ───────────────────────── Data ───────────────────────── */

const DOCS: DocumentSummary[] = initialDocuments().map(summaryOf);
const run = (id: string) => {
  const r = runBySample.get(id);
  if (!r) throw new Error(`missing fixture ${id}`);
  return r;
};
const S03 = run("sample-03");
const S05 = run("sample-05");
const S07 = run("sample-07");
const S07_SGST_READ = S07.extraction.output.total_sgst ?? "";
const S07_SGST_TRUE = "173864.92"; // printed on the invoice; equals CGST and the line items
const S07_ERRORS = S07.extraction.checks.filter((c) => !c.ok);
const S03_FIRST = S03.extraction.first_pass_failed;
const S05_ERROR = S05.extraction.checks.find((c) => !c.ok);
const COUNTS = {
  approved: DOCS.filter((d) => d.status === "approved").length,
  review: DOCS.filter((d) => d.status === "needs_review").length,
  failed: DOCS.filter((d) => d.status === "failed").length,
};

/* ───────────────────────── Layout helpers ───────────────────────── */

const MAIN = { x: 217, y: 49 }; // desktop main origin inside the window content
const CMAIN = { x: 0, y: 49 }; // compact main origin
const at = (o: { x: number; y: number }, x: number, y: number) => ({ x: o.x + x, y: o.y + y });

const nav = (queue: number): NavItem[] => [
  { id: "documents", label: "Documents", icon: <FileStack /> },
  { id: "queue", label: "Review queue", icon: <ListChecks />, badge: String(queue) },
  { id: "upload", label: "Upload", icon: <Upload /> },
  { id: "models", label: "Models", icon: <Boxes /> },
];
const NAV = nav(COUNTS.review);

function Shell({
  compact,
  active,
  crumb,
  children,
  queue = COUNTS.review,
}: {
  compact: boolean;
  active: string;
  crumb: string;
  children: ReactNode;
  /** Invoices waiting for review; one fewer after the approval in scene 5. */
  queue?: number;
}) {
  return (
    <AppShell
      brand="InvoiceLens"
      nav={nav(queue)}
      activeId={active}
      compact={compact}
      className="text-[14px]"
      topbar={
        <>
          <Breadcrumb items={["Demo workspace", crumb]} />
          <span className="ml-auto">
            <Badge mono>Synthetic data</Badge>
          </span>
        </>
      }
      footer={<p className="text-fg-muted px-1 text-[11px]">Explore workspace</p>}
    >
      <div className="relative h-full">{children}</div>
    </AppShell>
  );
}

function Abs({
  x,
  y,
  w,
  h,
  className,
  style,
  children,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("absolute", className)}
      style={{ left: x, top: y, width: w, height: h, ...style }}
    >
      {children}
    </div>
  );
}

/** Phone bottom bar in compact scenes. */
function TabBar({ active }: { active: string }) {
  return (
    <div className="border-line bg-bg-subtle absolute inset-x-0 bottom-0 grid h-14 grid-cols-4 border-t">
      {NAV.map((n) => (
        <div
          key={n.id}
          className={cn(
            "flex flex-col items-center justify-center gap-1 text-[11px] font-medium [&>svg]:size-4",
            n.id === active ? "text-fg" : "text-fg-muted",
          )}
        >
          {n.icon}
          {n.label === "Review queue" ? "Queue" : n.label}
        </div>
      ))}
    </div>
  );
}

function Title({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className="text-fg text-[20px] leading-7 font-medium tracking-[-0.02em]">{title}</p>
      <p className="text-fg-muted text-[13px]">{text}</p>
    </div>
  );
}

function PageViewer({ sample, w, h }: { sample: string; w: number; h: number }) {
  return (
    <div
      className="border-line bg-bg-subtle flex flex-col overflow-hidden rounded-lg border"
      style={{ width: w, height: h }}
    >
      <div className="border-line bg-surface text-fg-muted flex h-9 shrink-0 items-center gap-1 border-b px-1.5 [&_svg]:size-4">
        {[ZoomIn, ZoomOut, Maximize, RotateCw].map((I, i) => (
          <span key={i} className="grid size-7 place-items-center rounded-md">
            <I aria-hidden />
          </span>
        ))}
        <span className="tabular ml-auto pr-2 text-[11px]">Page 1 of 1</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={pageUrl(sample, 1)}
          alt=""
          className="ring-line mx-auto h-full w-auto bg-white object-contain object-top shadow-sm ring-1"
        />
      </div>
    </div>
  );
}

function ReviewHeader({
  name,
  status,
  confidence,
  pulse,
  t,
}: {
  name: string;
  status: DocumentSummary["status"];
  confidence: number | null;
  pulse?: number;
  t: number;
}) {
  return (
    <div className="flex h-10 items-center gap-3">
      <p className="text-fg truncate text-[15px] font-medium tracking-[-0.015em]">{name}</p>
      <SyntheticBadge />
      <span className="text-fg-muted ml-auto shrink-0 text-xs whitespace-nowrap">
        Confidence <Confidence value={confidence} />
      </span>
      <span className="relative">
        <StatusBadge status={status} />
        {pulse !== undefined ? (
          <Ring t={t} at={pulse} until={pulse + 1200} className="-inset-1 rounded-full" />
        ) : null}
      </span>
    </div>
  );
}

function ErrorRow({ field, message, h }: { field: string; message: string; h: number }) {
  return (
    <div
      className="border-danger/30 bg-danger-soft flex items-start gap-2 rounded-md border px-2.5 py-2 text-[12.5px]"
      style={{ height: h }}
    >
      <SeverityIcon severity="error" className="mt-0.5" />
      <span className="min-w-0">
        <span className="text-fg block font-medium">{field}</span>
        <span className="text-fg-2 line-clamp-2 block leading-snug">{message}</span>
      </span>
    </div>
  );
}

function PassRow({ text }: { text: string }) {
  return (
    <div className="text-fg-2 flex h-7 items-center gap-2 text-[12.5px]">
      <Tick className="size-3.5" title="" />
      <span className="truncate">{text}</span>
    </div>
  );
}

function FieldBox({
  label,
  value,
  placeholder,
  state,
  focused,
  selected,
  note,
  w,
}: {
  label: string;
  value: ReactNode;
  placeholder?: string;
  state?: "error" | "ok";
  focused?: boolean;
  selected?: boolean;
  note?: ReactNode;
  w?: number;
}) {
  return (
    <div className="grid gap-1" style={{ width: w }}>
      <span className="text-fg flex h-[18px] items-center gap-1.5 text-[12.5px] font-medium">
        {label}
        {state === "ok" ? <Tick className="size-3.5" title="" /> : null}
      </span>
      <span
        className={cn(
          "bg-surface text-fg tabular flex h-[34px] items-center justify-end rounded-md border px-2.5 font-mono text-[13px]",
          state === "error" ? "border-danger" : "border-line-strong",
          focused && "border-accent shadow-[0_0_0_3px_var(--accent-ring)]",
        )}
      >
        {value === "" || value === null ? (
          <span className="text-fg-faint w-full text-left font-sans">{placeholder}</span>
        ) : (
          <span className={cn(selected && "bg-accent-soft text-accent-ink")}>{value}</span>
        )}
      </span>
      <span className="text-fg-muted h-4 text-[11.5px]">{note}</span>
    </div>
  );
}

function Toast({
  title,
  body,
  t,
  at: show,
}: {
  title: string;
  body: string;
  t: number;
  at: number;
}) {
  return (
    <Appear t={t} at={show} y={-8} className="absolute top-14 right-4 z-40 w-[280px]">
      <div className="border-line-strong bg-surface shadow-pop flex gap-2.5 rounded-lg border p-3">
        <CircleCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="text-[13px]">
          <p className="text-fg font-medium">{title}</p>
          <p className="text-fg-muted">{body}</p>
        </div>
      </div>
    </Appear>
  );
}

function MiniButton({
  children,
  variant = "outline",
  className,
  pressed,
}: {
  children: ReactNode;
  variant?: "primary" | "outline";
  className?: string;
  pressed?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-[13px] font-medium [&_svg]:size-4",
        variant === "primary"
          ? "bg-accent text-accent-fg border-transparent"
          : "border-line-strong bg-surface text-fg",
        pressed && "opacity-80",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ───────────────────────── Scene 1: workspace ───────────────────────── */

const DOC_COLS = "grid-cols-[minmax(0,1fr)_150px_110px_130px_90px_120px]";

function DocRow({ d, compact }: { d: DocumentSummary; compact: boolean }) {
  if (compact)
    return (
      <div className="border-line grid h-[60px] content-center gap-1 border-b px-3">
        <span className="flex items-center justify-between gap-2">
          <span className="text-fg truncate text-[13px] font-medium">
            {d.supplier_name ?? d.filename}
          </span>
          <StatusBadge status={d.status} />
        </span>
        <span className="text-fg-muted flex justify-between text-[12px]">
          <span className="font-mono">{d.invoice_number ?? d.filename}</span>
          <span className="text-fg tabular">{formatINR(d.grand_total)}</span>
        </span>
      </div>
    );
  return (
    <div
      className={cn("border-line grid h-10 items-center gap-3 border-b px-4 text-[13px]", DOC_COLS)}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="text-fg truncate font-medium">{d.supplier_name ?? d.filename}</span>
      </span>
      <span className="truncate font-mono text-[12px]">{d.invoice_number ?? "-"}</span>
      <span className="tabular">{formatDate(d.invoice_date)}</span>
      <span className="text-fg tabular text-right">{formatINR(d.grand_total)}</span>
      <span className="text-right">
        <Confidence value={d.confidence} />
      </span>
      <span>
        <StatusBadge status={d.status} />
      </span>
    </div>
  );
}

function DocTableHead() {
  return (
    <div
      className={cn("border-line bg-bg-subtle grid h-9 items-center gap-3 border-b px-4", DOC_COLS)}
    >
      {["Supplier", "Invoice no.", "Date", "Total", "Confidence", "Status"].map((h) => (
        <span
          key={h}
          className={cn("label", (h === "Total" || h === "Confidence") && "text-right")}
        >
          {h}
        </span>
      ))}
    </div>
  );
}

function Stats({ t, compact }: { t: number; compact: boolean }) {
  const items = [
    { label: "Approved", value: COUNTS.approved },
    { label: "Need review", value: COUNTS.review },
    { label: "Failed", value: COUNTS.failed },
  ];
  return (
    <div className="hairline grid-cols-3">
      {items.map((s) => (
        <div key={s.label} className={cn("grid gap-1", compact ? "px-3 py-2" : "px-5 py-3")}>
          <span className="label">{s.label}</span>
          <span
            className={cn(
              "text-fg tabular leading-none font-medium tracking-tight",
              compact ? "text-[22px]" : "text-[28px]",
            )}
          >
            {Math.round(count(t, 400, 1600, 0, s.value))}
          </span>
        </div>
      ))}
    </div>
  );
}

function sceneWorkspace({ t, compact }: { t: number; compact: boolean }) {
  const clicked = t >= 5600;
  if (compact) {
    const rows = DOCS.slice(0, 6);
    return (
      <>
        <Shell compact active={clicked ? "upload" : "documents"} crumb="Documents">
          <Abs x={16} y={12} w={388}>
            <Title title="Documents" text="Every processed invoice, newest first." />
          </Abs>
          <Abs x={16} y={72} w={388}>
            <Stats t={t} compact />
          </Abs>
          <Abs
            x={16}
            y={152}
            w={388}
            className="border-line bg-surface overflow-hidden rounded-lg border"
          >
            {rows.map((d) => (
              <div key={d.id} className="relative">
                <DocRow d={d} compact />
                {d.status === "needs_review" ? (
                  <Ring t={t} at={2600} until={4600} className="inset-0.5" />
                ) : null}
              </div>
            ))}
          </Abs>
          <TabBar active={clicked ? "upload" : "documents"} />
        </Shell>
        <Cursor
          t={t}
          path={[
            { t: 1900, ...at(CMAIN, 380, 470) },
            { t: 2700, ...at(CMAIN, 300, 152 + 60 + 30) },
            { t: 3500, ...at(CMAIN, 300, 152 + 5 * 60 + 30) },
            { t: 4900, x: 262, y: 632 },
            { t: 5600, x: 262, y: 632, click: true },
          ]}
        />
      </>
    );
  }
  const rows = DOCS.slice(0, 9);
  return (
    <>
      <Shell compact={false} active={clicked ? "upload" : "documents"} crumb="Documents">
        <Abs x={20} y={16} w={863}>
          <Title
            title="Documents"
            text="Every processed invoice, newest first, with its status and confidence."
          />
        </Abs>
        <Abs x={20} y={88} w={863}>
          <Stats t={t} compact={false} />
        </Abs>
        <Abs
          x={20}
          y={180}
          w={863}
          h={395}
          className="border-line bg-surface overflow-hidden rounded-lg border"
        >
          <DocTableHead />
          {rows.map((d) => (
            <div key={d.id} className="relative">
              <DocRow d={d} compact={false} />
              {d.status === "needs_review" ? (
                <Ring t={t} at={2600} until={4600} className="inset-0.5" />
              ) : null}
            </div>
          ))}
        </Abs>
      </Shell>
      <Cursor
        t={t}
        path={[
          { t: 1900, x: 1080, y: 600 },
          { t: 2700, ...at(MAIN, 430, 236 + 40) },
          { t: 3300, ...at(MAIN, 430, 236 + 5 * 40) },
          { t: 3900, ...at(MAIN, 430, 236 + 7 * 40) },
          { t: 4900, x: 76, y: 142 },
          { t: 5600, x: 76, y: 142, click: true },
        ]}
      />
    </>
  );
}

/* ───────────────────────── Scene 2: process a sample ───────────────────────── */

const STAGE_START = 1900;
const STAGE_GAP = 600;

function SampleCard({
  id,
  t,
  running,
  thumbH,
  w,
}: {
  id: string;
  t: number;
  running: boolean;
  thumbH: number;
  w: number;
}) {
  const r = run(id);
  const shown = running ? r.events.filter((_, i) => t >= STAGE_START + i * STAGE_GAP) : [];
  const done = running && shown.length === r.events.length;
  const routed = t >= STAGE_START + r.events.length * STAGE_GAP;
  return (
    <div className="border-line bg-surface overflow-hidden rounded-lg border" style={{ width: w }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbUrl(id)}
        alt=""
        className="border-line w-full border-b bg-white object-cover object-top"
        style={{ height: thumbH }}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 p-3">
        <p className="text-fg h-5 truncate text-[13.5px] font-medium">{r.title}</p>
        <p className="text-fg-muted flex h-5 items-center gap-2 text-[12px]">
          <SyntheticBadge />
          <span className="min-w-0 truncate">{r.description}</span>
        </p>
        <div className="mt-1.5">
          {running && t >= 1500 ? (
            <ol className="grid">
              {shown.map((e, i) => {
                const current = i === shown.length - 1 && !done;
                const warn = e.event === "validated" && Number(e.data.errors) > 0;
                return (
                  <li key={i} className="flex h-[22px] items-center gap-2 text-[12.5px]">
                    {warn ? (
                      <SeverityIcon severity="warning" className="size-3.5" />
                    ) : current ? (
                      <span
                        className="border-accent size-3.5 shrink-0 rounded-full border-2 border-t-transparent"
                        style={{ transform: `rotate(${(t / 2.2) % 360}deg)` }}
                      />
                    ) : (
                      <Tick className="size-3.5" title="" />
                    )}
                    <span className={cn("truncate", current ? "text-fg font-medium" : "text-fg-2")}>
                      {describe(e)}
                    </span>
                  </li>
                );
              })}
              {routed ? (
                <li className="mt-2 flex items-center gap-3">
                  <StatusBadge status={r.status} />
                  <span className="text-accent-ink text-[12.5px] font-medium underline underline-offset-4">
                    View result
                  </span>
                </li>
              ) : null}
            </ol>
          ) : (
            <MiniButton className="w-full" pressed={running && t >= 1500 && t < 1650}>
              Process this sample
            </MiniButton>
          )}
        </div>
      </div>
    </div>
  );
}

function sceneProcess({ t, compact }: { t: number; compact: boolean }) {
  if (compact) {
    return (
      <>
        <Shell compact active="upload" crumb="Upload">
          <Abs x={16} y={12} w={388}>
            <Title title="Run a sample" text="Synthetic invoices through the real pipeline." />
          </Abs>
          <Abs x={16} y={76}>
            <SampleCard id="sample-03" t={t} running thumbH={130} w={388} />
          </Abs>
          <TabBar active="upload" />
        </Shell>
        <Cursor
          t={t}
          path={[
            { t: 300, ...at(CMAIN, 370, 520) },
            { t: 1300, ...at(CMAIN, 200, 76 + 130 + 1 + 12 + 20 + 6 + 20 + 6 + 18) },
            { t: 1500, ...at(CMAIN, 200, 76 + 130 + 1 + 12 + 20 + 6 + 20 + 6 + 18), click: true },
            { t: 2400, ...at(CMAIN, 330, 540) },
          ]}
        />
      </>
    );
  }
  const btnY = 88 + 170 + 1 + 12 + 20 + 6 + 20 + 6 + 18;
  return (
    <>
      <Shell compact={false} active="upload" crumb="Upload">
        <Abs x={20} y={16} w={863}>
          <Title
            title="Run a sample invoice"
            text="Synthetic invoices in the formats Indian businesses send. Each run replays the real pipeline."
          />
        </Abs>
        {["sample-01", "sample-03", "sample-04"].map((id, i) => (
          <Abs key={id} x={20 + i * 294} y={88}>
            <SampleCard id={id} t={t} running={id === "sample-03"} thumbH={170} w={275} />
          </Abs>
        ))}
      </Shell>
      <Cursor
        t={t}
        path={[
          { t: 300, x: 980, y: 600 },
          { t: 1300, ...at(MAIN, 314 + 137, btnY) },
          { t: 1500, ...at(MAIN, 314 + 137, btnY), click: true },
          { t: 2400, ...at(MAIN, 560, 560) },
        ]}
      />
    </>
  );
}

/* ───────────────────────── Scene 3: what the validators caught ───────────────────────── */

const S03_PASSING = [
  "Supplier GSTIN check character matches",
  "Buyer GSTIN check character matches",
  "Intra-state (23): CGST = SGST, no IGST",
  "Line taxable value = qty × rate",
  "Tax totals equal the sum of line items",
  "Supplier GSTIN matches the e-invoice QR",
  "Invoice number matches the e-invoice QR",
];

function ChecksCard({ t, compact }: { t: number; compact: boolean }) {
  const after = t >= 3200;
  const conf = t < 4600 ? null : count(t, 4600, 5600, 0, 0.99);
  return (
    <div className="border-line bg-surface grid gap-2 rounded-lg border p-3.5">
      <div className="flex h-6 items-center gap-2">
        <span className="text-fg text-[13px] font-medium">Checks</span>
        <span className="label">{after ? "After repair" : "First pass"}</span>
        <span className="ml-auto text-[12px]">
          {after ? (
            <span className="text-success inline-flex items-center gap-1 font-medium">
              <Tick className="size-3.5" title="" /> No problems
            </span>
          ) : (
            <span className="text-danger font-medium">{S03_FIRST.length} problems</span>
          )}
        </span>
      </div>
      <div className="relative" style={{ height: 2 * 72 }}>
        {S03_FIRST.map((c, i) => (
          <Appear
            key={c.code}
            t={t}
            at={-1}
            dur={1}
            until={3200}
            className="absolute inset-x-0"
            style={{ top: i * 72 }}
          >
            <div className="relative">
              <ErrorRow field="Grand total" message={c.message} h={66} />
              <Ring t={t} at={400} until={2900} />
            </div>
          </Appear>
        ))}
        <Appear t={t} at={3500} className="absolute inset-x-0 top-0">
          <div className="border-success/30 bg-success-soft grid gap-1.5 rounded-md border px-2.5 py-2 text-[12.5px]">
            <span className="text-fg flex items-center gap-2 font-medium">
              <Tick className="size-3.5" title="" /> Grand total matches the e-invoice QR
            </span>
            <span className="text-fg-2 flex items-center gap-2">
              <Tick className="size-3.5" title="" /> Taxable + taxes + round-off = grand total
            </span>
          </div>
        </Appear>
        <Appear t={t} at={3800} className="absolute inset-x-0" style={{ top: 72 }}>
          <div className="border-line bg-bg-subtle flex h-[66px] items-center justify-between rounded-md border px-3 text-[12.5px]">
            <span className="text-fg-2">Repair pass kept: 0 errors left</span>
            <span className="text-fg">
              Confidence{" "}
              <span className="text-success tabular font-medium">
                {conf === null ? "-" : `${Math.round(conf * 100)}%`}
              </span>
            </span>
          </div>
        </Appear>
      </div>
      <div className="border-line grid border-t pt-2">
        <span className="label mb-1">Passed</span>
        {S03_PASSING.slice(0, compact ? 7 : 7).map((p) => (
          <PassRow key={p} text={p} />
        ))}
      </div>
    </div>
  );
}

function sceneValidators({ t, compact }: { t: number; compact: boolean }) {
  const status = t >= 4600 ? "approved" : "processing";
  if (compact)
    return (
      <Shell compact active="queue" crumb="Review">
        <Abs x={16} y={10} w={388}>
          <ReviewHeader
            name="Akshar Agro Products LLP"
            status={status}
            confidence={t >= 4600 ? 0.99 : null}
            t={t}
          />
        </Abs>
        <Abs x={16} y={58} w={388}>
          <ChecksCard t={t} compact />
        </Abs>
      </Shell>
    );
  return (
    <Shell compact={false} active="queue" crumb="Review">
      <Abs x={20} y={12} w={863}>
        <ReviewHeader
          name="Office scan: Akshar Agro Products LLP"
          status={status}
          confidence={t >= 4600 ? 0.99 : null}
          t={t}
        />
      </Abs>
      <Abs x={20} y={64}>
        <PageViewer sample="sample-03" w={400} h={512} />
      </Abs>
      <Abs x={440} y={64} w={443}>
        <ChecksCard t={t} compact={false} />
      </Abs>
    </Shell>
  );
}

/* ───────────────────────── Scenes 4 and 5: review sample 07 ───────────────────────── */

const ERR_LABEL: Record<string, string> = {
  "tax.cgst_ne_sgst": "Total SGST",
  "arith.sum": "Total SGST",
  "arith.grand_total": "Grand total",
};

type ReviewState = {
  errorsAppearAt: number[];
  errorsGoneAt?: number[];
  sgst: ReactNode;
  sgstFocused: boolean;
  sgstSelected?: boolean;
  sgstRing?: [number, number];
  sgstNote?: ReactNode;
  status: DocumentSummary["status"];
  cleanAt?: number;
};

function S07Checks({ t, s, rowH, gap }: { t: number; s: ReviewState; rowH: number; gap: number }) {
  const clean = s.cleanAt !== undefined && t >= s.cleanAt;
  return (
    <div className="border-line bg-surface grid gap-2 rounded-lg border p-3.5">
      <div className="flex h-6 items-center gap-2">
        <span className="text-fg text-[13px] font-medium">Checks</span>
        <span className="ml-auto text-[12px]">
          {clean ? (
            <span className="text-success inline-flex items-center gap-1 font-medium">
              <Tick className="size-3.5" title="" /> No problems · re-checked in the browser
            </span>
          ) : (
            <span className="text-danger font-medium">{S07_ERRORS.length} problems</span>
          )}
        </span>
      </div>
      <div className="relative" style={{ height: S07_ERRORS.length * (rowH + gap) - gap }}>
        {S07_ERRORS.map((c, i) => (
          <Appear
            key={c.code}
            t={t}
            at={s.errorsAppearAt[i] ?? 0}
            dur={(s.errorsAppearAt[i] ?? 0) < 0 ? 1 : 420}
            until={s.errorsGoneAt?.[i]}
            className="absolute inset-x-0"
            style={{ top: i * (rowH + gap) }}
          >
            <ErrorRow field={ERR_LABEL[c.code] ?? "Invoice"} message={c.message} h={rowH} />
          </Appear>
        ))}
        {clean ? (
          <Appear t={t} at={s.cleanAt ?? 0} className="absolute inset-x-0 top-0">
            <div className="border-success/30 bg-success-soft text-fg flex items-center gap-2 rounded-md border px-2.5 py-2 text-[12.5px]">
              <Tick className="size-3.5" title="" /> CGST equals SGST, totals add up, grand total
              matches
            </div>
          </Appear>
        ) : null}
      </div>
    </div>
  );
}

/** Desktop: CGST, SGST and grand total in one row (141 px each). Compact: stacked. Each field is
 * 76 px tall (18 label + 4 + 34 input + 4 + 16 note). */
function Totals({ t, s, compact }: { t: number; s: ReviewState; compact: boolean }) {
  const out = S07.extraction.output;
  const clean = s.cleanAt !== undefined && t >= s.cleanAt;
  const w = compact ? 388 : 141;
  return (
    <div className="grid gap-2">
      <span className="label">Totals</span>
      <div className={cn("grid gap-x-2.5 gap-y-2.5", compact ? "grid-cols-1" : "grid-cols-3")}>
        <FieldBox w={w} label="Total CGST" value={formatINR(out.total_cgst, false)} state="ok" />
        <div className="relative">
          <FieldBox
            w={w}
            label="Total SGST"
            value={s.sgst}
            focused={s.sgstFocused}
            selected={s.sgstSelected}
            state={clean ? undefined : "error"}
            note={s.sgstNote}
          />
          {s.sgstRing ? (
            <Ring t={t} at={s.sgstRing[0]} until={s.sgstRing[1]} className="-inset-1.5" />
          ) : null}
        </div>
        <FieldBox
          w={w}
          label="Grand total"
          value={formatINR(out.grand_total, false)}
          state={clean ? "ok" : "error"}
        />
      </div>
    </div>
  );
}

function ActionBar({ t, clickAt }: { t: number; clickAt?: number }) {
  return (
    <div className="flex items-center gap-2">
      <MiniButton
        variant="primary"
        className="w-[110px]"
        pressed={clickAt !== undefined && t >= clickAt && t < clickAt + 160}
      >
        Approve
      </MiniButton>
      <MiniButton>Save</MiniButton>
      <MiniButton className="ml-auto">Next</MiniButton>
    </div>
  );
}

/** Desktop review layout for sample 07. Error row i centre: main (661, 142 + 70 i). SGST input
 * centre: main (661, 409). Approve centre: main (495, 553). */
function ReviewDesktop({ t, s, clickAt }: { t: number; s: ReviewState; clickAt?: number }) {
  return (
    <Shell compact={false} active="queue" crumb="Review">
      <Abs x={20} y={12} w={863}>
        <ReviewHeader name="Clean PDF: Deccan Enterprises" status={s.status} confidence={0} t={t} />
      </Abs>
      <Abs x={20} y={64}>
        <PageViewer sample="sample-07" w={400} h={512} />
      </Abs>
      <Abs x={440} y={64} w={443}>
        <S07Checks t={t} s={s} rowH={64} gap={6} />
      </Abs>
      <Abs x={440} y={344} w={443}>
        <Totals t={t} s={s} compact={false} />
      </Abs>
      <Abs x={440} y={535} w={443}>
        <ActionBar t={t} clickAt={clickAt} />
      </Abs>
    </Shell>
  );
}

function ReviewTabs({ active }: { active: "checks" | "fields" }) {
  return (
    <div className="border-line flex h-11 border-b px-2">
      {(["Invoice", "Fields", "Checks"] as const).map((l) => {
        const on = l.toLowerCase() === active;
        return (
          <span
            key={l}
            className={cn(
              "relative grid flex-1 place-items-center text-[13px] font-medium",
              on ? "text-fg" : "text-fg-muted",
            )}
          >
            {l === "Checks" ? `Checks (${S07_ERRORS.length})` : l}
            {on ? (
              <span className="bg-accent absolute inset-x-6 bottom-0 h-0.5 rounded-full" />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

function sceneMismatch({ t, compact }: { t: number; compact: boolean }) {
  const focused = t >= 4600;
  const s: ReviewState = {
    errorsAppearAt: [500, 800, 1100],
    sgst: formatINR(S07_SGST_READ, false),
    sgstFocused: focused,
    sgstSelected: focused,
    sgstRing: [1800, 4400],
    status: "needs_review",
  };
  if (compact) {
    const tab = t >= 4400 ? "fields" : "checks";
    return (
      <>
        <Shell compact active="queue" crumb="Review">
          <ReviewTabs active={tab} />
          {tab === "checks" ? (
            <Abs x={16} y={56} w={388}>
              <S07Checks t={t} s={s} rowH={60} gap={8} />
            </Abs>
          ) : (
            <Abs x={16} y={60} w={388}>
              <Totals t={t} s={{ ...s, sgstRing: undefined }} compact />
            </Abs>
          )}
        </Shell>
        <Cursor
          t={t}
          path={[
            { t: 2800, ...at(CMAIN, 370, 470) },
            { t: 4000, ...at(CMAIN, 200, 56 + 14 + 24 + 8 + 30) },
            { t: 4400, ...at(CMAIN, 200, 56 + 14 + 24 + 8 + 30), click: true },
            { t: 5600, ...at(CMAIN, 300, 330) },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <ReviewDesktop t={t} s={s} />
      <Cursor
        t={t}
        path={[
          { t: 2800, x: 1060, y: 590 },
          { t: 4000, ...at(MAIN, 661, 64 + 14 + 24 + 8 + 32) },
          { t: 4400, ...at(MAIN, 661, 64 + 14 + 24 + 8 + 32), click: true },
          { t: 5400, ...at(MAIN, 700, 400) },
        ]}
      />
    </>
  );
}

function sceneCorrect({ t, compact }: { t: number; compact: boolean }) {
  const typing = t >= 300;
  const approved = t >= 5800;
  const s: ReviewState = {
    errorsAppearAt: [-1, -1, -1], // already on screen from the previous scene
    errorsGoneAt: [2300, 2550, 2800],
    sgst: typing ? (
      <Typing text={S07_SGST_TRUE} t={t} start={300} cps={6} />
    ) : (
      formatINR(S07_SGST_READ, false)
    ),
    sgstFocused: t < 4600,
    sgstSelected: !typing,
    sgstNote: t >= 3600 ? `Edited (was ${S07_SGST_READ})` : undefined,
    status: approved ? "approved" : "needs_review",
    cleanAt: 3100,
  };
  const toast = (
    <Toast
      t={t}
      at={5800}
      title="Approved"
      body="1 field corrected. Simulated: kept in this tab."
    />
  );
  if (compact) {
    return (
      <>
        <Shell compact active="queue" crumb="Review">
          <ReviewTabs active="fields" />
          <Abs x={16} y={60} w={388}>
            <Totals t={t} s={s} compact />
          </Abs>
          <Abs x={16} y={350} w={388}>
            <Appear t={t} at={3100}>
              <div className="border-success/30 bg-success-soft text-fg flex items-center gap-2 rounded-md border px-2.5 py-2 text-[12.5px]">
                <Tick className="size-3.5" title="" /> No problems · re-checked in the browser
              </div>
            </Appear>
          </Abs>
          <div className="border-line bg-bg-subtle absolute inset-x-0 bottom-0 flex h-14 items-center gap-2 border-t px-4">
            <MiniButton
              variant="primary"
              className="h-10 w-[180px]"
              pressed={t >= 5400 && t < 5560}
            >
              Approve
            </MiniButton>
            <MiniButton className="ml-auto h-10">Next</MiniButton>
          </div>
          {approved ? (
            <Abs x={16} y={398}>
              <StatusBadge status="approved" />
            </Abs>
          ) : null}
        </Shell>
        {toast}
        <Cursor
          t={t}
          path={[
            { t: 4000, ...at(CMAIN, 200, 60 + 26 + 76 + 10 + 18 + 4 + 17) },
            { t: 5200, x: 106, y: 632 },
            { t: 5400, x: 106, y: 632, click: true },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <ReviewDesktop t={t} s={s} clickAt={5400} />
      {toast}
      <Cursor
        t={t}
        path={[
          { t: 4000, ...at(MAIN, 661, 344 + 26 + 18 + 4 + 17) },
          { t: 5200, ...at(MAIN, 495, 553) },
          { t: 5400, ...at(MAIN, 495, 553), click: true },
        ]}
      />
    </>
  );
}

/* ───────────────────────── Scene 6: unrecognised document ───────────────────────── */

function EmptyLines() {
  return (
    <div className="grid gap-2">
      <span className="label">Line items</span>
      <div className="border-line-strong bg-bg-subtle grid h-[118px] place-items-center content-center gap-2 rounded-lg border border-dashed text-center">
        <p className="text-fg-muted text-[13px]">No line items were read from this page.</p>
        <MiniButton className="h-[34px] w-[110px]">
          <Plus aria-hidden /> Add line
        </MiniButton>
      </div>
    </div>
  );
}

function S05Error({ t }: { t: number }) {
  return (
    <div className="border-line bg-surface grid gap-2 rounded-lg border p-3.5">
      <div className="flex h-6 items-center gap-2">
        <span className="text-fg text-[13px] font-medium">Checks</span>
        <span className="text-danger ml-auto text-[12px] font-medium">1 problem</span>
      </div>
      <div className="relative">
        <ErrorRow field="Invoice" message={S05_ERROR?.message ?? ""} h={52} />
        <Ring t={t} at={600} until={2400} />
      </div>
    </div>
  );
}

function sceneEdgeCase({ t, compact }: { t: number; compact: boolean }) {
  if (compact) {
    return (
      <>
        <Shell compact active="queue" crumb="Review" queue={COUNTS.review - 1}>
          <Abs x={16} y={8} w={388}>
            <ReviewHeader
              name="Deccan Steels Pvt. Ltd."
              status="needs_review"
              confidence={0}
              pulse={2400}
              t={t}
            />
          </Abs>
          <Abs x={16} y={58} w={388}>
            <S05Error t={t} />
          </Abs>
          <Abs x={16} y={176} w={388}>
            <EmptyLines />
          </Abs>
          <Abs x={16} y={330} w={388} className="grid grid-cols-2 gap-3">
            <FieldBox label="Supplier name" value="" placeholder="Type from the page" />
            <FieldBox label="Supplier GSTIN" value="" placeholder="15 characters" />
          </Abs>
        </Shell>
        <Cursor
          t={t}
          path={[
            { t: 2600, ...at(CMAIN, 370, 520) },
            { t: 3600, ...at(CMAIN, 210, 176 + 26 + 59 + 17) },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <Shell compact={false} active="queue" crumb="Review" queue={COUNTS.review - 1}>
        <Abs x={20} y={12} w={863}>
          <ReviewHeader
            name="Photocopy: Deccan Steels Pvt. Ltd."
            status="needs_review"
            confidence={0}
            pulse={2400}
            t={t}
          />
        </Abs>
        <Abs x={20} y={64}>
          <PageViewer sample="sample-05" w={400} h={512} />
        </Abs>
        <Abs x={440} y={64} w={443}>
          <S05Error t={t} />
        </Abs>
        <Abs x={440} y={190} w={443} className="grid gap-2">
          <span className="label">Supplier</span>
          <div className="grid grid-cols-2 gap-x-[17px]">
            <FieldBox label="Name" value="" placeholder="Type from the page" />
            <FieldBox label="GSTIN" value="" placeholder="15 characters" />
          </div>
        </Abs>
        <Abs x={440} y={300} w={443}>
          <EmptyLines />
        </Abs>
      </Shell>
      <Cursor
        t={t}
        path={[
          { t: 2600, x: 1040, y: 590 },
          { t: 3600, ...at(MAIN, 661, 300 + 26 + 59 + 17) },
        ]}
      />
    </>
  );
}

/* ───────────────────────── Scene 7: export ───────────────────────── */

const EXPORT_JSON = JSON.stringify(
  {
    supplier: {
      name: S07.extraction.output.supplier.name,
      gstin: S07.extraction.output.supplier.gstin,
    },
    buyer: { name: S07.extraction.output.buyer.name, gstin: S07.extraction.output.buyer.gstin },
    invoice_number: S07.extraction.output.invoice_number,
    invoice_date: S07.extraction.output.invoice_date,
    place_of_supply: S07.extraction.output.place_of_supply,
    total_taxable: S07.extraction.output.total_taxable,
    total_cgst: S07.extraction.output.total_cgst,
    total_sgst: S07_SGST_TRUE,
    total_igst: S07.extraction.output.total_igst,
    grand_total: S07.extraction.output.grand_total,
  },
  null,
  2,
);

const APPROVED = DOCS.filter((d) => d.status === "approved" || d.id === S07.document_id).map((d) =>
  d.id === S07.document_id ? { ...d, status: "approved" as const } : d,
);

function ExportMenu({ t }: { t: number }) {
  return (
    <Appear t={t} at={1600} dur={160} y={-4} until={3000} className="absolute z-30 w-60">
      <div className="border-line-strong bg-surface shadow-pop grid rounded-lg border p-1">
        <span className="bg-surface-2 text-fg flex h-9 items-center rounded-md px-2.5 text-[13px]">
          JSON, schema-locked
        </span>
        <span className="text-fg-2 flex h-9 items-center rounded-md px-2.5 text-[13px]">
          CSV, one row per line item
        </span>
      </div>
    </Appear>
  );
}

function JsonPanel({ t }: { t: number }) {
  return (
    <Appear t={t} at={3200} className="h-full">
      <div className="border-line-strong bg-bg-subtle shadow-pop flex h-full flex-col overflow-hidden rounded-lg border">
        <div className="border-line flex h-10 items-center gap-2 border-b px-3">
          <span className="text-fg font-mono text-[12px]">invoicelens-approved.json</span>
          <span className="ml-auto">
            <Badge mono>Schema-locked</Badge>
          </span>
        </div>
        <pre className="text-fg-2 min-h-0 flex-1 overflow-hidden p-3 font-mono text-[11.5px] leading-[1.55]">
          <Stream text={EXPORT_JSON} t={t} start={3400} wps={16} />
        </pre>
      </div>
    </Appear>
  );
}

function sceneExport({ t, compact }: { t: number; compact: boolean }) {
  const toast = (
    <Toast
      t={t}
      at={6000}
      title="Downloaded invoicelens-approved.json"
      body={`${APPROVED.length} approved invoices, built in your browser.`}
    />
  );
  const tabs = (
    <div className="border-line flex h-9 gap-1 border-b">
      {["All", "Needs review", "Approved", "Failed"].map((l) => (
        <span
          key={l}
          className={cn(
            "relative px-3 text-[13px] leading-9 font-medium",
            l === "Approved" ? "text-fg" : "text-fg-muted",
          )}
        >
          {l}
          {l === "Approved" ? (
            <span className="bg-accent absolute inset-x-2 bottom-0 h-0.5 rounded-full" />
          ) : null}
        </span>
      ))}
    </div>
  );
  if (compact) {
    return (
      <>
        <Shell compact active="documents" crumb="Documents" queue={COUNTS.review - 1}>
          <Abs x={16} y={12} w={388} className="flex items-start justify-between">
            <p className="text-fg text-[20px] leading-7 font-medium tracking-[-0.02em]">
              Documents
            </p>
            <MiniButton className="w-[112px]" pressed={t >= 1400 && t < 1560}>
              <Download aria-hidden /> Export
            </MiniButton>
          </Abs>
          <Abs x={148} y={52}>
            <ExportMenu t={t} />
          </Abs>
          <Abs x={16} y={60} w={388} className="overflow-hidden">
            {tabs}
          </Abs>
          <Abs
            x={16}
            y={108}
            w={388}
            className="border-line bg-surface overflow-hidden rounded-lg border"
          >
            {APPROVED.slice(0, 7).map((d) => (
              <DocRow key={d.id} d={d} compact />
            ))}
          </Abs>
          <Abs x={16} y={108} w={388} h={440}>
            <JsonPanel t={t} />
          </Abs>
          <TabBar active="documents" />
        </Shell>
        {toast}
        <Cursor
          t={t}
          path={[
            { t: 300, ...at(CMAIN, 260, 400) },
            { t: 1200, ...at(CMAIN, 316, 30) },
            { t: 1400, ...at(CMAIN, 316, 30), click: true },
            { t: 2300, ...at(CMAIN, 268, 52 + 4 + 18) },
            { t: 2800, ...at(CMAIN, 268, 52 + 4 + 18), click: true },
            { t: 3600, ...at(CMAIN, 380, 520) },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <Shell compact={false} active="documents" crumb="Documents" queue={COUNTS.review - 1}>
        <Abs x={20} y={16} w={863} className="flex items-start justify-between">
          <Title title="Documents" text="Every processed invoice, newest first." />
          <MiniButton className="w-40" pressed={t >= 1400 && t < 1560}>
            <Download aria-hidden /> Export approved
          </MiniButton>
        </Abs>
        <Abs x={643} y={58}>
          <ExportMenu t={t} />
        </Abs>
        <Abs x={20} y={72} w={863}>
          {tabs}
        </Abs>
        <Abs
          x={20}
          y={120}
          w={863}
          h={455}
          className="border-line bg-surface overflow-hidden rounded-lg border"
        >
          <DocTableHead />
          {APPROVED.map((d) => (
            <DocRow key={d.id} d={d} compact={false} />
          ))}
        </Abs>
        <Abs x={463} y={120} w={420} h={455}>
          <JsonPanel t={t} />
        </Abs>
      </Shell>
      {toast}
      <Cursor
        t={t}
        path={[
          { t: 300, x: 700, y: 520 },
          { t: 1200, ...at(MAIN, 803, 34) },
          { t: 1400, ...at(MAIN, 803, 34), click: true },
          { t: 2300, ...at(MAIN, 763, 58 + 4 + 18) },
          { t: 2800, ...at(MAIN, 763, 58 + 4 + 18), click: true },
          { t: 3600, ...at(MAIN, 380, 520) },
        ]}
      />
    </>
  );
}

/* ───────────────────────── Scene list ───────────────────────── */

export const scenes: WalkthroughScene[] = [
  {
    id: "workspace",
    title: "The workspace",
    caption:
      "Invoices arrive as PDFs, scans and phone photos. Clean ones are approved on their own; the rest wait for a person.",
    duration: 6500,
    render: sceneWorkspace,
  },
  {
    id: "process",
    title: "Process a sample",
    caption:
      "Pick a sample and watch it go through the pipeline: render, read, check, repair once, route.",
    duration: 8000,
    render: sceneProcess,
  },
  {
    id: "validators",
    title: "The checks catch a misread",
    caption:
      "The model misread the grand total. The arithmetic check and the e-invoice QR code both disagreed, so the model got one more look.",
    duration: 7000,
    render: sceneValidators,
  },
  {
    id: "mismatch",
    title: "A mismatch goes to a person",
    caption:
      "On this intra-state invoice SGST does not equal CGST. The repair pass did not fix it, so it goes to the review queue instead of the books.",
    duration: 7000,
    render: sceneMismatch,
  },
  {
    id: "correct",
    title: "Correct and approve",
    caption:
      "The reviewer types the value from the page. The same GST rules run in the browser as they type, and every check passes before approval.",
    duration: 8500,
    render: sceneCorrect,
  },
  {
    id: "edge-case",
    title: "An unrecognised document",
    caption:
      "This photocopy came back with no line items. Nothing is guessed: it goes to review with an empty form, ready to fill in by hand.",
    duration: 7000,
    render: sceneEdgeCase,
  },
  {
    id: "export",
    title: "Export validated JSON",
    caption:
      "Approved invoices export as schema-locked JSON, or one CSV row per line item, ready for an accounting system.",
    duration: 8000,
    render: sceneExport,
  },
];
