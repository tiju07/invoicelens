import { LazyCharts } from "@/components/benchmarks/charts-lazy";
import { FieldHeatmap } from "@/components/benchmarks/field-heatmap";
import { benchmarks } from "@/lib/benchmarks";
import { formatMs, formatPercent, formatUSD } from "@/lib/format";

/**
 * Measured results, shown only when `lib/generated/benchmarks.json` holds a published run
 * (written by evals/report.py). Empty today: no paid benchmark run has been done.
 */
export function BenchmarkResults() {
  const b = benchmarks.backends;
  return (
    <>
      <section aria-labelledby="overall" className="flex flex-col gap-4">
        <h2 id="overall" className="text-xl font-medium">
          Results
        </h2>
        <div className="bg-surface relative overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Overall results by backend</caption>
            <thead className="text-fg-muted border-b text-left">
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
                      <span className="text-fg-muted block text-xs font-normal">{x.model}</span>
                    )}
                  </th>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPercent(x.overall.field_f1, 1)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPercent(x.overall.line_item_f1, 1)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPercent(x.overall.doc_exact_match, 1)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPercent(x.overall.final_valid, 1)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatUSD(x.overall.cost_per_1k_usd)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatMs(x.overall.latency_p50_ms)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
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
        <h2 id="fields" className="text-xl font-medium">
          Field by field
        </h2>
        <FieldHeatmap backends={b} />
      </section>
      <section aria-labelledby="loses" className="flex flex-col gap-3">
        <h2 id="loses" className="text-xl font-medium">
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
  );
}
