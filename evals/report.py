"""Combine benchmark runs into EVALS.md, results/summary.json (served by the API) and the copy the
/benchmarks page is built from (frontend/lib/generated/benchmarks.json).

    uv run python report.py runs/<run-a> runs/<run-b> --label anthropic_vlm="Claude Sonnet 5.5"

Only measured numbers from the given run directories are reported; nothing is filled in by hand.
"""

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent
FRONTEND_COPY = HERE.parent / "frontend" / "lib" / "generated" / "benchmarks.json"
SPLITS = ("test_seen", "test_unseen", "real")
SPLIT_NAMES = {
    "test_seen": "Seen templates",
    "test_unseen": "Unseen templates",
    "real": "Real invoices",
}


def _pct(v: float | None) -> str:
    return "n/a" if v is None else f"{100 * v:.1f}%"


def _usd(v: float | None) -> str:
    return "n/a" if v is None else f"${v:,.2f}"


def _ms(v: int | None) -> str:
    return "n/a" if v is None else f"{v / 1000:.1f} s"


def build(runs: list[dict[str, Any]], labels: dict[str, str]) -> dict[str, Any]:
    backends = []
    for run in runs:
        res = run["results"]
        overall = res.get("all", {})
        backends.append(
            {
                "name": run["name"],
                "backend": run["backend"],
                "label": labels.get(run["backend"], run["backend"]),
                "model": run.get("model"),
                "splits": {s: res[s] for s in SPLITS if s in res},
                "overall": {k: v for k, v in overall.items() if not k.startswith("per_")},
                "per_field_f1": overall.get("per_field_f1", {}),
                "per_line_field_f1": overall.get("per_line_field_f1", {}),
                "top_errors": overall.get("top_errors", []),
                "finished_at": run.get("finished_at"),
            }
        )
    summary: dict[str, Any] = {"generated_at": datetime.now(UTC).isoformat(), "backends": backends}
    serving = HERE / "results" / "serving.json"  # written by serving/bench.py
    if serving.exists():
        summary["serving"] = json.loads(serving.read_text())
    return summary


def markdown(summary: dict[str, Any]) -> str:
    b = summary["backends"]
    lines = [
        "# InvoiceLens benchmark",
        "",
        f"Generated {summary['generated_at'][:10]} from {len(b)} run(s) in `evals/runs/`."
        " Every number below was measured by `evals/run.py`; see `evals/README.md` for the method.",
        "",
        "## Overall",
        "",
        "| Backend | Field F1 | Line-item F1 | Doc exact match | Valid first pass"
        " | Valid after repair | $ / 1k docs | p50 | p95 |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for x in b:
        o = x["overall"]
        lines.append(
            f"| {x['label']} | {_pct(o.get('field_f1'))} | {_pct(o.get('line_item_f1'))} | "
            f"{_pct(o.get('doc_exact_match'))} | {_pct(o.get('first_pass_valid'))} | "
            f"{_pct(o.get('final_valid'))} | {_usd(o.get('cost_per_1k_usd'))} | "
            f"{_ms(o.get('latency_p50_ms'))} | {_ms(o.get('latency_p95_ms'))} |"
        )
    lines += [
        "",
        "## Generalisation gap (document exact match)",
        "",
        "| Backend | " + " | ".join(SPLIT_NAMES.values()) + " |",
        "|---|" + "---:|" * len(SPLIT_NAMES),
    ]
    for x in b:
        cells = [_pct(x["splits"].get(s, {}).get("doc_exact_match")) for s in SPLITS]
        lines.append(f"| {x['label']} | " + " | ".join(cells) + " |")
    lines += ["", "## Where each backend loses", ""]
    for x in b:
        worst = sorted(x["per_field_f1"].items(), key=lambda kv: kv[1])[:5]
        lines.append(
            f"- **{x['label']}**: lowest field F1 on "
            + ", ".join(f"`{f}` ({_pct(v)})" for f, v in worst)
        )
    if s := summary.get("serving"):
        lines += [
            "",
            f"## Self-hosted serving ({s['model']} on 1x {s['gpu']}, measured by serving/bench.py)",
            "",
        ]
        if "cold_start_s" in s:
            lines += [
                f"Cold start (scaled to zero, first request end to end): {s['cold_start_s']} s",
                "",
            ]
        lines += [
            "| Concurrency | Docs / minute | p50 | p95 | GPU $ / 1k docs |",
            "|---:|---:|---:|---:|---:|",
        ]
        for c in (1, 4, 16):
            if r := s.get(f"c{c}"):
                lines.append(
                    f"| {c} | {r['docs_per_minute']} | {r['p50_s']} s | {r['p95_s']} s"
                    f" | ${r['usd_per_1k_docs']} |"
                )
    return "\n".join(lines) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("runs", nargs="+", type=Path)
    ap.add_argument("--label", action="append", default=[], help="backend=Display name")
    ap.add_argument("--out", type=Path, default=HERE / "results")
    args = ap.parse_args()
    labels = dict(item.split("=", 1) for item in args.label)
    runs = [json.loads((r / "summary.json").read_text()) for r in args.runs]
    summary = build(runs, labels)
    args.out.mkdir(exist_ok=True)
    body = json.dumps(summary, indent=1)
    (args.out / "summary.json").write_text(body)
    FRONTEND_COPY.write_text(body + "\n")
    (HERE.parent / "EVALS.md").write_text(markdown(summary))
    print(f"Wrote {args.out / 'summary.json'}, {FRONTEND_COPY.name} and EVALS.md")


if __name__ == "__main__":
    main()
