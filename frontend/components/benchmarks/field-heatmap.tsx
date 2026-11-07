import type { BackendResult } from "@/lib/benchmarks";
import { formatPercent } from "@/lib/format";

/** Per-field F1 as a table whose cells are shaded by value (one hue, light to dark). */
export function FieldHeatmap({ backends }: { backends: BackendResult[] }) {
  const fields = Array.from(new Set(backends.flatMap((b) => Object.keys(b.per_field_f1)))).sort();
  return (
    <div className="bg-card relative overflow-x-auto rounded-lg border">
      <table className="w-full text-xs">
        <caption className="sr-only">Field F1 per field and backend</caption>
        <thead className="text-muted-foreground border-b">
          <tr>
            <th scope="col" className="px-2 py-2 text-left font-medium">
              Field
            </th>
            {backends.map((b) => (
              <th key={b.name} scope="col" className="px-2 py-2 text-right font-medium">
                {b.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {fields.map((f) => (
            <tr key={f} className="border-b last:border-0">
              <th
                scope="row"
                className="px-2 py-1.5 text-left font-mono font-normal whitespace-nowrap"
              >
                {f}
              </th>
              {backends.map((b) => {
                const v = b.per_field_f1[f];
                return (
                  <td
                    key={b.name}
                    className="num px-2 py-1.5 text-right"
                    style={
                      v === undefined
                        ? undefined
                        : {
                            background: `color-mix(in oklab, var(--chart-1) ${Math.round(v * 55)}%, transparent)`,
                          }
                    }
                  >
                    {v === undefined ? "–" : formatPercent(v, 1)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
