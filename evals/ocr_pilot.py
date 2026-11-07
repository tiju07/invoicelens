"""Pick the OCR engine for the OCR + LLM backend: how many label values does each recover?

    uv run python ocr_pilot.py --n 50              # RapidOCR, locally
    uv run python ocr_pilot.py --n 50 --tesseract-dir <dir of .txt from tesseract>

Metric: for each document, the share of key label values (GSTINs, invoice number, HSN codes,
line taxable values, totals) that appear verbatim in the OCR text. A downstream LLM can only
extract what the OCR actually read. Also reports seconds per page on this machine's CPU.
"""

import argparse
import json
import re
import statistics
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent


def inr(value: str) -> str:
    whole, frac = f"{float(value):.2f}".split(".")
    head, tail = whole[:-3], whole[-3:]
    groups: list[str] = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    if head:
        groups.insert(0, head)
    return ",".join([*groups, tail]) + "." + frac


def key_values(label: dict[str, Any]) -> list[str]:
    vals = [label["invoice_number"], inr(label["grand_total"]), inr(label["total_taxable"])]
    vals += [g for g in (label["supplier"]["gstin"], label["buyer"]["gstin"]) if g]
    for li in label["line_items"]:
        vals.append(inr(li["taxable_value"]))
        if li["hsn_sac"]:
            vals.append(li["hsn_sac"])
    return vals


def norm(s: str) -> str:
    return re.sub(r"\s+", "", s).upper()


def recall(text: str, label: dict[str, Any]) -> float:
    t = norm(text)
    vals = key_values(label)
    return sum(norm(v) in t for v in vals) / len(vals)


def rapidocr_texts(docs: list[dict[str, Any]], dataset: Path) -> tuple[dict[str, str], float]:
    from app.backends.ocr_llm import ocr_words
    from PIL import Image

    out, pages, started = {}, 0, time.perf_counter()
    for d in docs:
        parts = []
        for img in d["images"]:
            _, texts = ocr_words(Image.open(dataset / img))
            parts.append("\n".join(texts))
            pages += 1
        out[d["id"]] = "\n".join(parts)
    return out, (time.perf_counter() - started) / max(pages, 1)


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--dataset", type=Path, default=HERE.parent / "data" / "synth")
    ap.add_argument("--n", type=int, default=50)
    ap.add_argument("--tesseract-dir", type=Path, help="tesseract output: <id>.txt per document")
    ap.add_argument("--tesseract-seconds", type=float, default=None)
    ap.add_argument("--list", action="store_true", help="print the image paths of the pilot set")
    args = ap.parse_args()
    records = [json.loads(line) for line in (args.dataset / "manifest.jsonl").open()]
    docs = [r for r in records if r["split"] == "val"][: args.n]
    if args.list:
        for d in docs:
            print(d["id"], " ".join(d["images"]))
        return
    results = {}
    texts, spp = rapidocr_texts(docs, args.dataset)
    results["rapidocr"] = (texts, spp)
    if args.tesseract_dir:
        tt = {d["id"]: (args.tesseract_dir / f"{d['id']}.txt").read_text() for d in docs}
        results["tesseract"] = (tt, args.tesseract_seconds)
    report = {}
    for name, (tx, seconds) in results.items():
        per_doc = [recall(tx[d["id"]], d["label"]) for d in docs]
        by_profile: dict[str, list[float]] = {}
        for d, r in zip(docs, per_doc, strict=True):
            by_profile.setdefault(d["augment"], []).append(r)
        report[name] = {
            "docs": len(docs),
            "key_value_recall": round(statistics.mean(per_doc), 4),
            "seconds_per_page": round(seconds, 2) if seconds else None,
            "by_profile": {k: round(statistics.mean(v), 3) for k, v in sorted(by_profile.items())},
        }
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / "ocr_pilot.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
