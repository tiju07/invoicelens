"""OCR + text LLM backend: RapidOCR (PP-OCR models on ONNX Runtime) reads the page, then the fast
Claude model turns the text into the schema.

Engine chosen by evals/ocr_pilot.py on 50 synthetic invoices: RapidOCR recovered 99.2% of key
label values verbatim against Tesseract 5.5's 83.3% (results in evals/results/ocr_pilot.json).
"""

import asyncio
import io
from functools import lru_cache
from typing import Any

import numpy as np
from PIL import Image
from rapidocr import RapidOCR
from rapidocr.utils.output import RapidOCROutput

from app.backends.anthropic_vlm import AnthropicVLM
from app.backends.base import PageImage
from app.backends.prompt import SYSTEM_OCR
from app.config import get_settings


@lru_cache(maxsize=1)
def _engine() -> RapidOCR:
    return RapidOCR()


def layout_text(boxes: np.ndarray | None, texts: tuple[str, ...]) -> str:
    """Rebuild printed lines from word boxes: group by vertical centre, order left to right."""
    if boxes is None or not texts:
        return ""
    items = []
    for box, text in zip(boxes, texts, strict=True):
        ys, xs = box[:, 1], box[:, 0]
        items.append(
            (float(ys.mean()), float(xs.min()), float(xs.max()), float(ys.max() - ys.min()), text)
        )
    items.sort()
    height = float(np.median([i[3] for i in items])) or 10.0
    lines: list[list[tuple[float, float, float, float, str]]] = []
    for item in items:
        if lines and abs(item[0] - lines[-1][0][0]) < height * 0.6:
            lines[-1].append(item)
        else:
            lines.append([item])
    out = []
    for line in lines:
        line.sort(key=lambda i: i[1])
        parts, prev_end = [], None
        for _, x0, x1, _, text in line:
            # Wide gaps (table columns) become " | " so the LLM can tell cells apart.
            sep = "" if prev_end is None else (" | " if x0 - prev_end > height * 1.5 else " ")
            parts.append(sep + text)
            prev_end = x1
        out.append("".join(parts))
    return "\n".join(out)


def ocr_words(image: Image.Image) -> tuple[np.ndarray | None, tuple[str, ...]]:
    """Word boxes (N x 4 x 2 pixel corners) and their text."""
    result = _engine()(np.asarray(image.convert("RGB")))
    # The full pipeline (detect + classify + recognise) always returns a RapidOCROutput.
    assert isinstance(result, RapidOCROutput)  # noqa: S101 -- narrows the library's union type
    return result.boxes, tuple(result.txts or ())


def ocr_page(data: bytes) -> str:
    return layout_text(*ocr_words(Image.open(io.BytesIO(data))))


class OcrLLM(AnthropicVLM):
    name = "ocr_llm"
    system = SYSTEM_OCR
    use_fallbacks = False  # no server-side refusal fallback for the Haiku tier

    def __init__(self) -> None:
        super().__init__(model=get_settings().llm_model_fast)

    async def content(self, pages: list[PageImage]) -> list[dict[str, Any]]:
        texts = [await asyncio.to_thread(ocr_page, p.data) for p in pages]
        body = "\n\n".join(
            f"--- Page {p.page_no} ---\n{t}" for p, t in zip(pages, texts, strict=True)
        )
        return [{"type": "text", "text": body}]
