"""Measure the deployed vLLM endpoint: cold start, throughput and latency. Costs GPU time.

    uv run --project ../evals python bench.py --n 64     (reads VLLM_BASE_URL / VLLM_API_KEY)

1. Cold start: waits until the endpoint has scaled to zero (no request for --idle seconds), then
   times the first request end to end.
2. Throughput at concurrency 1, 4 and 16 over --n validation documents: docs/minute, p50/p95.
Writes evals/results/serving.json; cost per 1,000 documents = GPU $/hour / (docs per hour).
"""

import argparse
import asyncio
import json
import os
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "evals"))

from app.backends.base import PageImage  # noqa: E402
from app.backends.vllm_vlm import VllmVLM  # noqa: E402
from app.pipeline.extract import model_pages  # noqa: E402
from PIL import Image  # noqa: E402

# https://modal.com/pricing, read 2026-11-07 (per second x 3600)
GPU_USD_PER_HOUR = {"L4": 0.000222 * 3600, "A10": 0.000306 * 3600, "L40S": 0.000542 * 3600}


async def one(
    backend: VllmVLM, pages: list[PageImage], sem: asyncio.Semaphore | None = None
) -> float:
    async with sem or asyncio.Semaphore():
        started = time.perf_counter()
        await backend.extract(pages)
        return time.perf_counter() - started


async def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--n", type=int, default=64)
    ap.add_argument("--gpu", default="L4")
    ap.add_argument(
        "--idle", type=int, default=6 * 60, help="seconds to wait so the endpoint scales to zero"
    )
    ap.add_argument("--skip-cold", action="store_true")
    args = ap.parse_args()
    prompt = (
        f"Benchmark the GPU endpoint (~{args.n * 3} requests on 1x {args.gpu}). Proceed? [y/N] "
    )
    if input(prompt).strip().lower() != "y":
        sys.exit("Cancelled.")
    rows = [
        json.loads(line)
        for line in (ROOT / "data" / "synth" / "manifest.jsonl").open()
        if '"split": "val"' in line
    ]
    docs = [
        model_pages([Image.open(ROOT / "data" / "synth" / p) for p in r["images"]], 1568)
        for r in rows[: args.n]
    ]
    backend = VllmVLM()
    result: dict[str, object] = {
        "gpu": args.gpu,
        "model": os.environ.get("VLLM_MODEL"),
        "n": len(docs),
    }
    if not args.skip_cold:
        print(f"waiting {args.idle}s for scale-to-zero...")
        await asyncio.sleep(args.idle)
        result["cold_start_s"] = round(await one(backend, docs[0]), 1)
    for conc in (1, 4, 16):
        sem = asyncio.Semaphore(conc)
        started = time.perf_counter()
        lat = sorted(await asyncio.gather(*(one(backend, d, sem) for d in docs)))
        wall = time.perf_counter() - started
        per_hour = len(docs) / wall * 3600
        result[f"c{conc}"] = {
            "docs_per_minute": round(per_hour / 60, 1),
            "p50_s": round(statistics.median(lat), 2),
            "p95_s": round(lat[int(0.95 * (len(lat) - 1))], 2),
            "usd_per_1k_docs": round(GPU_USD_PER_HOUR[args.gpu] / per_hour * 1000, 3),
        }
        print(conc, result[f"c{conc}"])
    out = ROOT / "evals" / "results" / "serving.json"
    out.write_text(json.dumps(result, indent=1))
    print(f"wrote {out}")


if __name__ == "__main__":
    asyncio.run(main())
