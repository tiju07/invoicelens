"""Deterministic backend for demos, tests and CI: no network, no keys, no cost.

For the bundled synthetic samples it returns the true label, optionally with scripted misreads:
`first_pass_misreads` are fixed by the repair loop; `persistent_misreads` survive it, so the demo
also shows a document that needs a human reviewer. Unknown
documents get an empty draft, which routes them to human review.
"""

import io
import json
from pathlib import Path
from typing import Any

from PIL import Image

from app.backends.base import BackendResult, PageImage, RepairRequest
from app.schemas.draft import DraftInvoice, Extraction, empty_draft

SAMPLES_DIR = Path(__file__).parent.parent / "samples"


def _set_path(data: dict[str, Any], path: str, value: object) -> None:
    *parents, leaf = path.split(".")
    node: Any = data
    for p in parents:
        node = node[int(p)] if p.isdigit() else node[p]
    node[int(leaf) if leaf.isdigit() else leaf] = value


def dhash(image: Image.Image) -> int:
    """64-bit difference hash: stable across JPEG re-encoding and library versions."""
    small = image.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    px = list(small.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (px[row * 9 + col] > px[row * 9 + col + 1])
    return bits


def load_samples() -> list[dict[str, Any]]:
    path = SAMPLES_DIR / "samples.json"
    if not path.exists():
        return []
    samples: list[dict[str, Any]] = json.loads(path.read_text())
    return samples


def match_sample(samples: list[dict[str, Any]], page: PageImage) -> dict[str, Any] | None:
    h = dhash(Image.open(io.BytesIO(page.data)))
    best = min(samples, key=lambda s: (int(s["dhash"], 16) ^ h).bit_count(), default=None)
    if best is None or (int(best["dhash"], 16) ^ h).bit_count() > 6:
        return None
    return best


class FakeBackend:
    name = "fake"
    model = "fake-1"

    def __init__(self) -> None:
        self.samples = load_samples()

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult:
        sample = match_sample(self.samples, pages[0]) if pages else None
        if sample is None:
            draft = empty_draft()
            uncertain = ["invoice"]
        else:
            label = json.loads(json.dumps(sample["label"]))
            misreads = dict(sample.get("persistent_misreads", {}))
            if repair is None:
                misreads |= sample.get("first_pass_misreads", {})
            for path, value in misreads.items():
                _set_path(label, path, value)
            draft = DraftInvoice.model_validate(label)
            uncertain = []
        return BackendResult(
            extraction=Extraction(invoice=draft, uncertain_fields=uncertain),
            model=self.model,
            latency_ms=0,
        )
