"""Run one extraction backend over test documents and score it.

    # Real invoices (after real_set.py): add the "real" split
    uv run python run.py --backend anthropic_vlm --splits test_seen,test_unseen,real --n 150
    # Free: what would this cost? (no API calls)
    uv run python run.py --backend anthropic_vlm --splits test_seen,test_unseen --n 150 --estimate
    # Paid run (asks for confirmation first)
    uv run python run.py --backend anthropic_vlm --splits test_seen,test_unseen --n 150
    # CI smoke: recorded responses, no network
    uv run python run.py --backend recorded --recorded fixtures/smoke.jsonl

Uses the production pipeline (`run_pipeline`): same prompt, validators, repair loop and scoring.
"""

import argparse
import asyncio
import json
import sys
import time
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from app.backends import get_backend
from app.backends.base import BackendResult, ExtractionBackend, PageImage, RepairRequest
from app.backends.prompt import SYSTEM_IMAGES as SYSTEM
from app.config import get_settings
from app.pipeline.extract import run_pipeline
from app.pricing import PRICES
from app.schemas.draft import Extraction
from PIL import Image

from metrics import Aggregate, score_document

HERE = Path(__file__).parent
REAL = HERE.parent / "data" / "real"
# Synthetic documents are generated on a fixed "today"; validate them against the same date.
SYNTH_TODAY = datetime(2026, 10, 1, tzinfo=UTC).date()


class RecordedBackend:
    """Replays a stored response (first pass and optional repair) for one document."""

    name = "recorded"

    def __init__(self, first: dict[str, Any] | None, repair: dict[str, Any] | None) -> None:
        self.first, self.repair = first, repair

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult:
        raw = self.repair if repair is not None else self.first
        return BackendResult(
            extraction=Extraction.model_validate(raw) if raw else None, model="recorded"
        )


def load_docs(dataset: Path, splits: list[str], n: int | None) -> list[dict[str, Any]]:
    """Synthetic splits come from --dataset; the "real" split from data/real (real_set.py)."""
    out = []
    for split in splits:
        root = REAL if split == "real" else dataset
        records = [json.loads(line) for line in (root / "manifest.jsonl").open()]
        chosen = [r for r in records if r["split"] == split]
        for r in chosen[:n] if n else chosen:
            out.append({**r, "images": [str(root / p) for p in r["images"]]})
    return out


def estimate(docs: list[dict[str, Any]], model: str, repair_rate: float) -> None:
    """Rough pre-run cost estimate from image sizes and label sizes (no API calls).

    Image tokens use the documented approximation (width x height / 750) after the pipeline's
    resize to a 1568 px long edge. Output covers the JSON plus a thinking allowance; the range
    brackets "no thinking" to "thinking twice as long as the answer".
    """
    price = PRICES.get(model)
    if price is None:
        sys.exit(f"No official price on file for {model}; add it to app/pricing.py first.")
    max_px = get_settings().model_image_max_px
    system_tokens = len(SYSTEM) / 3.5 + 1500  # prompt text + JSON schema
    total_in = total_out = 0.0
    for d in docs:
        for img_path in d["images"]:
            w, h = Image.open(img_path).size
            scale = min(1.0, max_px / max(w, h))
            total_in += (w * scale) * (h * scale) / 750
        total_in += system_tokens
        total_out += len(json.dumps(d["label"])) / 3.0
    calls = 1 + repair_rate
    lo_in, lo_out = total_in * calls, total_out * calls
    hi_out = lo_out * 3
    lo = (Decimal(lo_in) * price.input + Decimal(lo_out) * price.output) / 1_000_000
    hi = (Decimal(lo_in) * price.input + Decimal(hi_out) * price.output) / 1_000_000
    print(
        f"{len(docs)} documents on {model}: ~{lo_in / len(docs):,.0f} input and "
        f"{lo_out / len(docs):,.0f}-{hi_out / len(docs):,.0f} output tokens per document "
        f"(repair rate assumed {repair_rate:.0%}).\n"
        f"Estimated cost: ${lo:.2f} - ${hi:.2f}  (price source: {price.source}, {price.retrieved})"
    )


async def run_one(
    doc: dict[str, Any], backend: ExtractionBackend, sem: asyncio.Semaphore
) -> dict[str, Any]:
    # Real invoices are dated in the real world; synthetic ones relative to their fixed "today".
    today = SYNTH_TODAY if doc.get("synthetic", True) else datetime.now(UTC).date()
    async with sem:
        images = [Image.open(p).convert("RGB") for p in doc["images"]]
        started = time.perf_counter()
        try:
            result = await run_pipeline(images, backend, today=today)
        except Exception as e:  # noqa: BLE001 -- one failing document must not abort a paid run
            return {
                "id": doc["id"],
                "split": doc["split"],
                "augment": doc.get("augment"),
                "error": repr(e),
                "label": doc["label"],
            }
        wall_ms = int((time.perf_counter() - started) * 1000)
    final = result.final
    return {
        "id": doc["id"],
        "split": doc["split"],
        "template": doc.get("template"),
        "augment": doc.get("augment"),
        "label": doc["label"],
        "prediction": final.draft.model_dump(mode="json"),
        "uncertain_fields": final.uncertain,
        "first_pass_valid": result.first.report.ok,
        "final_valid": final.report.ok,
        "repaired": result.repaired,
        "confidence": result.confidence,
        "cost_usd": str(result.cost_usd) if result.cost_usd is not None else None,
        "latency_ms": result.latency_ms or wall_ms,
        "input_tokens": result.input_tokens,
        "output_tokens": result.output_tokens,
        "model": result.model,
        "notes": [n for c in result.calls for n in c.notes],
    }


def summarize(records: list[dict[str, Any]]) -> dict[str, Any]:
    groups: dict[str, Aggregate] = defaultdict(Aggregate)
    for rec in records:
        s = score_document(rec["label"], rec.get("prediction"))
        for key in ("all", rec["split"], f"augment:{rec.get('augment')}"):
            groups[key].add(s, rec)
    return {
        k: {**v.summary(), "top_errors": v.errors_by_field.most_common(8)}
        for k, v in sorted(groups.items())
    }


async def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--backend", required=True)
    ap.add_argument("--dataset", type=Path, default=HERE.parent / "data" / "synth")
    ap.add_argument("--splits", default="test_seen,test_unseen")
    ap.add_argument("--n", type=int, default=None, help="documents per split")
    ap.add_argument("--recorded", type=Path, help="JSONL of recorded responses (CI smoke)")
    ap.add_argument("--estimate", action="store_true", help="print a cost estimate and exit")
    ap.add_argument("--repair-rate", type=float, default=0.25)
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--name", default=None)
    ap.add_argument("--yes", action="store_true", help="skip the confirmation prompt")
    args = ap.parse_args()

    if args.recorded:
        rows = [json.loads(line) for line in args.recorded.open()]
        records = []
        for row in rows:
            recorded = RecordedBackend(row["response"], row.get("repair_response"))
            blank = Image.new("RGB", (32, 32), "white")
            result = await run_pipeline([blank], recorded, today=SYNTH_TODAY)
            records.append(
                {
                    "id": row["id"],
                    "split": row["split"],
                    "augment": row.get("augment"),
                    "label": row["label"],
                    "prediction": result.final.draft.model_dump(mode="json"),
                    "first_pass_valid": result.first.report.ok,
                    "final_valid": result.final.report.ok,
                    "repaired": result.repaired,
                }
            )
        summary = summarize(records)
        print(json.dumps(summary["all"], indent=1, default=str))
        return

    docs = load_docs(args.dataset, args.splits.split(","), args.n)
    if args.estimate:
        model = (
            get_settings().vlm_model_frontier if args.backend == "anthropic_vlm" else args.backend
        )
        estimate(docs, model, args.repair_rate)
        return
    backend = get_backend(args.backend)
    if args.backend != "fake" and not args.yes:
        answer = input(f"Run {len(docs)} documents on {args.backend}? This costs money. [y/N] ")
        if answer.strip().lower() != "y":
            sys.exit("Cancelled.")
    name = args.name or f"{args.backend}-{datetime.now(UTC):%Y%m%d-%H%M%S}"
    out = HERE / "runs" / name
    out.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(args.concurrency)
    records = []
    with (out / "predictions.jsonl").open("w") as f:
        for k, coro in enumerate(
            asyncio.as_completed([run_one(d, backend, sem) for d in docs]), start=1
        ):
            rec = await coro
            records.append(rec)
            f.write(json.dumps(rec, default=str) + "\n")
            f.flush()
            if k % 10 == 0 or k == len(docs):
                print(f"{k}/{len(docs)}", file=sys.stderr)
    ok = [r for r in records if "error" not in r]
    summary = {
        "name": name,
        "backend": args.backend,
        "model": ok[0]["model"] if ok else None,
        "dataset": str(args.dataset.name),
        "splits": args.splits.split(","),
        "errors": len(records) - len(ok),
        "finished_at": datetime.now(UTC).isoformat(),
        # An errored document scores as an empty prediction: failures lower the numbers.
        "results": summarize(records),
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=1, default=str))
    print(json.dumps(summary["results"].get("all", {}), indent=1, default=str))
    if records and len(ok) < len(records):
        print(f"{len(records) - len(ok)} documents errored; see predictions.jsonl", file=sys.stderr)


if __name__ == "__main__":
    asyncio.run(main())
