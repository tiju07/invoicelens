"""Write the fixtures for the static frontend demo by running the real pipeline offline.

    uv run python -m scripts.export_static_fixtures

For every bundled sample this renders the file, runs `run_pipeline` with the deterministic fake
backend (no network, no keys, no cost), scores and routes the result exactly as the worker does,
and records the SSE events it emitted. Output:

- frontend/fixtures/pipeline-runs.json: one record per sample (extraction, checks, events, status)
- frontend/public/demo/pages/<sample>-p<n>.webp: the rendered pages, downscaled for the web
- frontend/public/demo/thumbs/<sample>.jpg: the sample thumbnails

Nothing here calls a paid service. The values are what the keyless demo backend produces, which
the static site labels as simulated.
"""

import asyncio
import json
import shutil
import uuid
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

from app.backends.fake import SAMPLES_DIR, FakeBackend, load_samples
from app.config import get_settings
from app.pipeline.classify_page import classify
from app.pipeline.extract import run_pipeline
from app.pipeline.render import render
from app.pipeline.route import route

FRONTEND = Path(__file__).parent.parent.parent / "frontend"
TODAY = date(2026, 11, 1)  # fixed, so the export is reproducible
WEB_MAX_PX = 1400


def _json(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    raise TypeError(f"not serialisable: {type(value)}")


async def run_sample(sample: dict[str, Any], backend: FakeBackend) -> dict[str, Any]:
    settings = get_settings()
    data = (SAMPLES_DIR / sample["file"]).read_bytes()
    rendered = render(data, settings.render_dpi, settings.max_pages)
    pages_dir = FRONTEND / "public" / "demo" / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)
    pages = []
    for p in rendered:
        kind = classify(p.page_no, p.image)
        web = p.image.copy()
        web.thumbnail((WEB_MAX_PX, WEB_MAX_PX))
        web.save(pages_dir / f"{sample['id']}-p{p.page_no}.webp", "WEBP", quality=72, method=6)
        pages.append(
            {"page_no": p.page_no, "width": web.width, "height": web.height, "kind": str(kind)}
        )

    events: list[dict[str, Any]] = [{"event": "stage", "data": {"stage": "rendering"}}]

    async def on_event(event: str, payload: dict[str, Any]) -> None:
        events.append({"event": event, "data": payload})

    result = await run_pipeline(
        [p.image for p in rendered],
        backend,
        max_px=settings.model_image_max_px,
        repair_enabled=settings.repair_enabled,
        today=TODAY,
        on_event=on_event,
    )
    final = result.final
    status = route(result.confidence, settings.auto_approve_min_confidence)
    events.append(
        {
            "event": "routed",
            "data": {
                "status": str(status),
                "confidence": result.confidence,
                "errors": len(final.report.errors),
                "repaired": result.repaired,
            },
        }
    )
    return {
        "sample_id": sample["id"],
        "document_id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"invoicelens-demo/{sample['id']}")),
        "title": sample["title"],
        "description": sample["description"],
        "template": sample["template"],
        "filename": sample["filename"],
        "pages": pages,
        "status": str(status),
        "events": events,
        "extraction": {
            "backend": backend.name,
            "model_version": result.model,
            "output": final.draft.model_dump(mode="json"),
            "field_meta": {k: v.model_dump(mode="json") for k, v in result.field_meta.items()},
            "checks": [c.model_dump(mode="json") for c in final.report.checks],
            "qr_found": final.report.qr_found,
            "first_pass_errors": len(result.first.report.errors),
            "first_pass_failed": [
                c.model_dump(mode="json") for c in result.first.report.checks if not c.ok
            ],
            "uncertain_fields": final.uncertain,
            "disagreements": sorted(result.disagree),
            "notes": [n for c in result.calls for n in c.notes],
            "repaired": result.repaired,
            "confidence": result.confidence,
            "cost_usd": result.cost_usd,
            "latency_ms": result.latency_ms,
            "input_tokens": result.input_tokens,
            "output_tokens": result.output_tokens,
        },
    }


async def main() -> None:
    backend = FakeBackend()
    samples = load_samples()
    runs = [await run_sample(s, backend) for s in samples]
    out = FRONTEND / "fixtures" / "pipeline-runs.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(
            {
                "source": "backend/scripts/export_static_fixtures.py",
                "backend": "fake (deterministic, offline)",
                "today": TODAY.isoformat(),
                "runs": runs,
            },
            indent=1,
            default=_json,
        )
        + "\n"
    )
    thumbs = FRONTEND / "public" / "demo" / "thumbs"
    thumbs.mkdir(parents=True, exist_ok=True)
    for s in samples:
        shutil.copyfile(SAMPLES_DIR / s["thumbnail"], thumbs / f"{s['id']}.jpg")
    print(f"wrote {out} ({len(runs)} runs)")


if __name__ == "__main__":
    asyncio.run(main())
