"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import type { Benchmarks } from "@/lib/benchmarks";
import { formatPercent, formatUSD } from "@/lib/format";

const AXIS = { fill: "var(--muted-foreground)", fontSize: 12 };
const GRID = "var(--border)";
const pct = (v: number) => `${Math.round(v * 100)}%`;
// Recharts passes formatter values as `ValueType | undefined`; coerce once here.
const fPct1 = (v: unknown) => formatPercent(Number(v), 1);
const fPct0 = (v: unknown) => pct(Number(v));
const fSec = (v: unknown) => `${Number(v).toFixed(1)} s`;
const fScatter = (v: unknown, n: unknown) => (n === "Field F1" ? fPct1(v) : formatUSD(Number(v)));
const SPLITS = [
  { key: "test_seen", label: "Seen templates", color: "var(--chart-1)" },
  { key: "test_unseen", label: "Unseen templates", color: "var(--chart-2)" },
  { key: "real", label: "Real invoices", color: "var(--chart-3)" },
] as const;

function ChartCard({
  title,
  description,
  table,
  children,
  height = 280,
}: {
  title: string;
  description: string;
  table: React.ReactNode;
  children: React.ReactElement;
  height?: number;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="bg-card flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <figcaption>
          <span className="block font-semibold">{title}</span>
          <span className="text-muted-foreground block text-sm">{description}</span>
        </figcaption>
        <Button
          variant="outline"
          size="sm"
          className="min-h-9"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
        >
          {asTable ? "Show chart" : "Show table"}
        </Button>
      </div>
      {asTable ? (
        <div className="relative overflow-x-auto">{table}</div>
      ) : (
        <div style={{ height }} aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            {children}
          </ResponsiveContainer>
        </div>
      )}
      {!asTable && <div className="sr-only">{table}</div>}
    </figure>
  );
}

function SimpleTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-muted-foreground border-b text-left">
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={`px-2 py-1.5 font-medium ${i ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])} className="border-b last:border-0">
            {r.map((c, i) =>
              i === 0 ? (
                <th key={i} scope="row" className="px-2 py-1.5 text-left font-medium">
                  {c}
                </th>
              ) : (
                <td key={i} className="num px-2 py-1.5 text-right">
                  {c}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function BenchmarkCharts({ data }: { data: Benchmarks }) {
  const backends = [...data.backends].sort((a, b) => b.overall.field_f1 - a.overall.field_f1);
  const f1 = backends.map((b) => ({ name: b.label, value: b.overall.field_f1 }));
  const gap = backends.map((b) => ({
    name: b.label,
    test_seen: b.splits.test_seen?.doc_exact_match ?? null,
    test_unseen: b.splits.test_unseen?.doc_exact_match ?? null,
    real: b.splits.real?.doc_exact_match ?? null,
  }));
  const splitsPresent = SPLITS.filter((s) => gap.some((g) => g[s.key] !== null));
  const scatter = backends
    .filter((b) => b.overall.cost_per_1k_usd !== null)
    .map((b) => ({ name: b.label, cost: b.overall.cost_per_1k_usd ?? 0, f1: b.overall.field_f1 }));
  const latency = backends
    .filter((b) => b.overall.latency_p50_ms !== null)
    .map((b) => ({
      name: b.label,
      p50: (b.overall.latency_p50_ms ?? 0) / 1000,
      p95: (b.overall.latency_p95_ms ?? 0) / 1000,
    }));
  const rowHeight = Math.max(200, backends.length * 44 + 40);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ChartCard
        title="Field F1 by backend"
        description="All header fields, after normalising formats. Higher is better."
        height={rowHeight}
        table={
          <SimpleTable
            head={["Backend", "Field F1"]}
            rows={f1.map((d) => [d.name, formatPercent(d.value, 1)])}
          />
        }
      >
        <BarChart data={f1} layout="vertical" margin={{ left: 8, right: 48 }} barCategoryGap={10}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis
            type="number"
            domain={[0, 1]}
            tickFormatter={pct}
            tick={AXIS}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={140}
            tick={AXIS}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip formatter={fPct1} cursor={{ fill: "var(--muted)" }} />
          <Bar
            dataKey="value"
            name="Field F1"
            fill="var(--chart-1)"
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
          >
            <LabelList
              dataKey="value"
              position="right"
              formatter={fPct1}
              fill="var(--foreground)"
              fontSize={12}
            />
          </Bar>
        </BarChart>
      </ChartCard>

      <ChartCard
        title="The generalisation gap"
        description="Share of invoices with every critical field right, by test set."
        height={rowHeight + 30}
        table={
          <SimpleTable
            head={["Backend", ...splitsPresent.map((s) => s.label)]}
            rows={gap.map((g) => [
              g.name,
              ...splitsPresent.map((s) => (g[s.key] === null ? "–" : formatPercent(g[s.key], 1))),
            ])}
          />
        }
      >
        <BarChart
          data={gap}
          layout="vertical"
          margin={{ left: 8, right: 40 }}
          barGap={2}
          barCategoryGap={12}
        >
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis
            type="number"
            domain={[0, 1]}
            tickFormatter={pct}
            tick={AXIS}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={140}
            tick={AXIS}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip formatter={fPct1} cursor={{ fill: "var(--muted)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {splitsPresent.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              radius={[0, 4, 4, 0]}
              maxBarSize={12}
            >
              <LabelList
                dataKey={s.key}
                position="right"
                formatter={fPct0}
                fill="var(--foreground)"
                fontSize={11}
              />
            </Bar>
          ))}
        </BarChart>
      </ChartCard>

      {scatter.length > 0 && (
        <ChartCard
          title="Cost against accuracy"
          description="US$ per 1,000 invoices (API prices, or GPU hours over measured throughput) against field F1."
          table={
            <SimpleTable
              head={["Backend", "$ per 1k", "Field F1"]}
              rows={scatter.map((d) => [d.name, formatUSD(d.cost), formatPercent(d.f1, 1)])}
            />
          }
        >
          <ScatterChart margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
            <CartesianGrid stroke={GRID} />
            <XAxis
              type="number"
              dataKey="cost"
              name="$ per 1k"
              tick={AXIS}
              tickFormatter={(v: number) => `$${v}`}
            />
            <YAxis
              type="number"
              dataKey="f1"
              name="Field F1"
              domain={[0, 1]}
              tickFormatter={pct}
              tick={AXIS}
              width={44}
            />
            <ZAxis range={[90, 90]} />
            <Tooltip formatter={fScatter} />
            {/* One colour: identity comes from the direct labels, so any number of backends stays readable. */}
            <Scatter data={scatter} fill="var(--chart-1)" stroke="var(--card)" strokeWidth={2}>
              <LabelList dataKey="name" position="top" fill="var(--foreground)" fontSize={11} />
            </Scatter>
          </ScatterChart>
        </ChartCard>
      )}

      {latency.length > 0 && (
        <ChartCard
          title="Latency per invoice"
          description="Median and 95th percentile, seconds, including the repair pass when it ran."
          height={rowHeight}
          table={
            <SimpleTable
              head={["Backend", "p50", "p95"]}
              rows={latency.map((d) => [d.name, `${d.p50.toFixed(1)} s`, `${d.p95.toFixed(1)} s`])}
            />
          }
        >
          <BarChart data={latency} layout="vertical" margin={{ left: 8, right: 40 }} barGap={2}>
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis
              type="number"
              tick={AXIS}
              tickFormatter={(v: number) => `${v}s`}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={140}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={fSec} cursor={{ fill: "var(--muted)" }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar
              dataKey="p50"
              name="Median"
              fill="var(--chart-1)"
              radius={[0, 4, 4, 0]}
              maxBarSize={12}
            />
            <Bar
              dataKey="p95"
              name="95th percentile"
              fill="var(--chart-2)"
              radius={[0, 4, 4, 0]}
              maxBarSize={12}
            />
          </BarChart>
        </ChartCard>
      )}
    </div>
  );
}
