"""Redact personal data from real invoices before they are stored in the repo or sent to any API.

    uv run python -m scripts.redact invoice.pdf --out ../data/real/inv-001
    uv run python -m scripts.redact photo.jpg --out ../data/real/inv-002 --box 1:120,80,560,140

What is blacked out automatically (found with OCR, matched with patterns):
  phone numbers, e-mail addresses, Aadhaar numbers, bank account numbers, an individual's PAN, and
  with --personal-gstin the GSTIN of a proprietor (it contains the owner's personal PAN).
What is NOT detected: names and home addresses of individuals. Add those with --box
(page:x0,y0,x1,y1 in pixels of the 200 dpi render) after looking at the preview.

Only redacted pages are written (PNG). The input file is never copied. Always open the output and
check it by eye before using it; automatic detection can miss things.
"""

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw

from app.backends.ocr_llm import ocr_words
from app.pipeline.render import render

DPI = 200

PATTERNS: dict[str, re.Pattern[str]] = {
    "email": re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"),
    "phone": re.compile(
        r"(?:\+?91[\s-]?)?(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)|(?<!\d)0\d{2,4}[\s-]\d{6,8}(?!\d)"
    ),
    "aadhaar": re.compile(r"(?<!\d)[2-9]\d{3}\s?\d{4}\s?\d{4}(?!\d)"),
    "bank_account": re.compile(r"(?:A/?C|ACCOUNT)\D{0,12}(\d{9,18})", re.IGNORECASE),
    # PAN of an individual: the 4th character is P.
    "personal_pan": re.compile(r"(?<![A-Z0-9])[A-Z]{3}P[A-Z]\d{4}[A-Z](?![A-Z0-9])"),
}
PERSONAL_GSTIN = re.compile(
    r"(?<![A-Z0-9])\d{2}[A-Z]{3}P[A-Z]\d{4}[A-Z][1-9A-Z]Z[0-9A-Z](?![A-Z0-9])"
)


@dataclass
class Hit:
    page: int
    kind: str
    box: tuple[int, int, int, int]


def find_pii(image: Image.Image, page: int, personal_gstin: bool) -> list[Hit]:
    boxes, texts = ocr_words(image)
    hits = []
    for poly, text in zip(boxes if boxes is not None else [], texts, strict=False):
        xs, ys = poly[:, 0], poly[:, 1]
        pad = 8  # generous: photographed text is rarely axis-aligned
        box = (int(xs.min()) - pad, int(ys.min()) - pad, int(xs.max()) + pad, int(ys.max()) + pad)
        compact = text.replace(" ", "")
        for kind, pattern in PATTERNS.items():
            if pattern.search(text) or pattern.search(compact):
                hits.append(Hit(page, kind, box))
                break
        else:
            if personal_gstin and PERSONAL_GSTIN.search(compact.upper()):
                hits.append(Hit(page, "personal_gstin", box))
    return hits


def parse_box(spec: str) -> Hit:
    page, coords = spec.split(":")
    x0, y0, x1, y1 = (int(v) for v in coords.split(","))
    return Hit(int(page), "manual", (x0, y0, x1, y1))


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("input", type=Path)
    ap.add_argument("--out", type=Path, required=True, help="directory for redacted pages")
    ap.add_argument("--box", action="append", default=[], help="page:x0,y0,x1,y1 (repeatable)")
    ap.add_argument("--personal-gstin", action="store_true", help="also redact proprietors' GSTINs")
    ap.add_argument("--no-auto", action="store_true", help="only redact the --box regions")
    args = ap.parse_args()

    pages = render(args.input.read_bytes(), dpi=DPI)
    hits = [parse_box(b) for b in args.box]
    if not args.no_auto:
        for p in pages:
            hits += find_pii(p.image, p.page_no, args.personal_gstin)
    args.out.mkdir(parents=True, exist_ok=True)
    written = []
    for p in pages:
        img = p.image.convert("RGB")
        draw = ImageDraw.Draw(img)
        for h in hits:
            if h.page == p.page_no:
                draw.rectangle(h.box, fill="black")
        path = args.out / f"page-{p.page_no}.png"
        img.save(path)
        written.append(str(path))
    summary = {
        "source_name": args.input.name,
        "pages": written,
        "redactions": [{"page": h.page, "kind": h.kind, "box": h.box} for h in hits],
    }
    (args.out / "redaction.json").write_text(json.dumps(summary, indent=1))
    kinds: dict[str, int] = {}
    for h in hits:
        kinds[h.kind] = kinds.get(h.kind, 0) + 1
    print(f"Redacted {len(hits)} regions {kinds} into {args.out}.", file=sys.stderr)
    print(
        "Open every page and check it by eye: names and home addresses are not auto-detected.",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
