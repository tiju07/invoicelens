import data from "./generated/benchmarks.json";

/** Benchmark results written by evals/report.py from measured runs; empty until a run is published. */
export type SplitResult = {
  n: number;
  field_f1: number;
  line_item_f1: number;
  doc_exact_match: number | null;
  first_pass_valid: number | null;
  final_valid: number | null;
  repair_rate: number | null;
  cost_per_1k_usd: number | null;
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
};
export type BackendResult = {
  name: string;
  backend: string;
  label: string;
  model: string | null;
  splits: Partial<Record<"test_seen" | "test_unseen" | "real", SplitResult>>;
  overall: SplitResult;
  per_field_f1: Record<string, number>;
  per_line_field_f1: Record<string, number>;
  top_errors: [string, number][];
  finished_at: string | null;
};
export type Benchmarks = { generated_at: string | null; backends: BackendResult[] };

export const benchmarks = data as unknown as Benchmarks;
export const hasBenchmarks = benchmarks.backends.length > 0;
