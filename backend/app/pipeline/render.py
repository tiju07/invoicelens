"""Turn an upload (PDF, JPEG, PNG) into upright, deskewed page images."""

import io
import threading
from dataclasses import dataclass

import cv2
import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageOps

# PDFium is not thread-safe: two renders at once crash the process. Workers render in threads
# (asyncio.to_thread), so every PDFium call goes through this lock.
# ponytail: one lock per process; scale out with more worker processes if rendering is the bottleneck.
PDFIUM_LOCK = threading.Lock()

PDF_MAGIC = b"%PDF"
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class UnsupportedFileError(ValueError):
    pass


def sniff(data: bytes) -> str:
    """Content type from magic bytes; never trust the client's filename or header."""
    if data.startswith(PDF_MAGIC):
        return "application/pdf"
    if data.startswith(JPEG_MAGIC):
        return "image/jpeg"
    if data.startswith(PNG_MAGIC):
        return "image/png"
    raise UnsupportedFileError("Only PDF, JPEG and PNG files are supported.")


def count_pages(data: bytes) -> int:
    if sniff(data) != "application/pdf":
        return 1
    with PDFIUM_LOCK:
        pdf = pdfium.PdfDocument(data)
        try:
            return len(pdf)
        finally:
            pdf.close()


def skew_angle(img: Image.Image) -> float:
    """Text skew in degrees (counter-clockwise positive), from the min-area rectangle of ink."""
    gray = np.asarray(img.convert("L"))
    ys, xs = np.where(gray < 128)
    if len(xs) < 500:
        return 0.0
    angle = float(cv2.minAreaRect(np.column_stack([xs, ys]).astype(np.float32))[-1])
    # OpenCV's angle convention changed across versions; fold any value into (-45, 45].
    angle = (angle + 45) % 90 - 45
    return -angle  # image y axis points down, so flip to the usual counter-clockwise sign


def deskew(img: Image.Image, max_angle: float = 10.0) -> Image.Image:
    """Straighten small scan rotations; leaves upright and heavily rotated pages alone."""
    angle = skew_angle(img)
    if abs(angle) < 0.3 or abs(angle) > max_angle:
        return img
    return img.rotate(-angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white")


@dataclass
class RenderedPage:
    page_no: int
    image: Image.Image


def render(data: bytes, dpi: int = 300, max_pages: int = 20) -> list[RenderedPage]:
    kind = sniff(data)
    if kind == "application/pdf":
        with PDFIUM_LOCK:
            pdf = pdfium.PdfDocument(data)
            try:
                if len(pdf) > max_pages:
                    raise UnsupportedFileError(
                        f"PDF has {len(pdf)} pages; the limit is {max_pages}."
                    )
                images = [p.render(scale=dpi / 72).to_pil().convert("RGB") for p in pdf]
            finally:
                pdf.close()
    else:
        try:
            img = Image.open(io.BytesIO(data))
            img.load()
        except OSError as e:
            raise UnsupportedFileError("The image could not be decoded.") from e
        # Phone photos store orientation in EXIF instead of rotating pixels.
        images = [ImageOps.exif_transpose(img).convert("RGB")]
    return [RenderedPage(i + 1, deskew(img)) for i, img in enumerate(images)]


def to_jpeg(img: Image.Image, max_px: int | None = None, quality: int = 88) -> bytes:
    if max_px and max(img.size) > max_px:
        img = img.copy()
        img.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality, optimize=True)
    return buf.getvalue()
