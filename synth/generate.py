"""Generate the synthetic GST invoice dataset.

    uv run python generate.py --out ../data/synth --train 2000 --val 200 --test-seen 200 \
        --test-unseen 300 --workers 6

Splits: train / val / test_seen use the 20 seen templates (disjoint seeds); test_unseen uses
only the 5 held-out templates. Every document is validated (all GST validators must pass) and
its PDF text is checked for the key label values, so a template that forgets to print a field
fails loudly instead of producing a wrong label.
"""

import argparse
import hashlib
import json
import multiprocessing as mp
import random
import re
import sys
import time
from collections import Counter
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
from jinja2 import Environment
from PIL import Image
from playwright.sync_api import Browser, Playwright, sync_playwright

from augment import augment, pick_profile
from catalog import GST_2_0
from invoice_data import Doc, generate
from render import environment, inr, render
from templates_registry import SEEN, UNSEEN

SPLIT_OFFSETS = {"train": 0, "val": 1_000_000, "test_seen": 2_000_000, "test_unseen": 3_000_000}

_state: dict[str, Any] = {}


def template_for(split: str, index: int, base_seed: int) -> str:
    pool = sorted(UNSEEN if split == "test_unseen" else SEEN)
    order = pool[:]
    random.Random(base_seed + SPLIT_OFFSETS[split] + index // len(pool)).shuffle(order)
    return order[index % len(pool)]


def _pdf_text(pdf_path: Path) -> str:
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        return " ".join(page.get_textpage().get_text_bounded() for page in pdf)
    finally:
        pdf.close()


def check_printed(doc: Doc, text: str) -> None:
    """The rendered PDF must contain the critical label values (whitespace-insensitive)."""
    flat = re.sub(r"\s+", "", text).upper()
    inv = doc.invoice
    must = [inv.invoice_number, inr(inv.grand_total), inr(inv.total_taxable)]
    must += [g for g in (inv.supplier.gstin, inv.buyer.gstin) if g]
    missing = [m for m in must if re.sub(r"\s+", "", m).upper() not in flat]
    if missing:
        raise AssertionError(f"{doc.id}: rendered PDF lacks {missing}")


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _init_worker() -> None:
    pw: Playwright = sync_playwright().start()
    _state["pw"] = pw
    _state["browser"] = pw.chromium.launch(args=["--allow-file-access-from-files"])
    _state["env"] = environment()


def build_one(task: tuple[str, int, int, str]) -> dict[str, Any]:
    split, index, base_seed, out_dir = task
    template = template_for(split, index, base_seed)
    seed = base_seed + SPLIT_OFFSETS[split] + index
    constraints = (UNSEEN if split == "test_unseen" else SEEN)[template]
    doc = generate(seed, template, constraints)
    env: Environment = _state["env"]
    browser: Browser = _state["browser"]
    out = Path(out_dir) / split
    pdf, pages = render(doc, env, browser, out)
    check_printed(doc, _pdf_text(pdf))
    profile = pick_profile(seed)
    inputs = []
    for n, page in enumerate(pages, start=1):
        if profile == "clean":
            inputs.append(page)
            continue
        aug_path = out / f"{doc.id}_p{n}.{profile}.jpg"
        augment(Image.open(page), profile, seed * 31 + n).save(aug_path, quality=88)
        inputs.append(aug_path)
    (out / f"{doc.id}.html").unlink()  # reproducible from the seed; keep the dataset lean
    root = Path(out_dir)
    inv = doc.invoice
    return {
        "id": doc.id,
        "split": split,
        "template": template,
        "seed": seed,
        "augment": profile,
        "images": [str(p.relative_to(root)) for p in inputs],
        "image_sha256": [_sha(p) for p in inputs],
        "clean_images": [str(p.relative_to(root)) for p in pages],
        "pdf": str(pdf.relative_to(root)),
        "synthetic": True,
        "label": doc.label(),
        "meta": {
            "n_pages": len(pages),
            "n_lines": len(inv.line_items),
            "has_qr": doc.qr_token is not None,
            "has_upi_qr": doc.upi_uri is not None,
            "intra_state": doc.extras["intra"],
            "b2c": inv.buyer.gstin is None,
            "services": doc.extras["services"],
            "has_cess": doc.extras["has_cess"],
            "has_discount": doc.extras["has_discount"],
            "gst_regime": "gst2.0" if inv.invoice_date >= GST_2_0 else "pre-gst2.0",
        },
    }


def dataset_card(records: list[dict[str, Any]], args: argparse.Namespace) -> str:
    by_split = Counter(r["split"] for r in records)
    lines = [
        "# InvoiceLens synthetic GST invoices: dataset card",
        "",
        "**Synthetic data.** Every company, person, address, GSTIN, IRN and amount is generated."
        " GSTINs are checksum-valid but random, and e-invoice QR codes are signed with a public"
        " test key by a fake IRP (`iss` says so). Do not publish bulk GSTIN lists from this data.",
        "",
        f"Generated with base seed `{args.seed}`. Rebuild with the same command to get identical"
        " labels and HTML.",
        "",
        "## Splits",
        "",
        "| Split | Documents | Templates |",
        "|---|---:|---|",
    ]
    for split in SPLIT_OFFSETS:
        if by_split[split]:
            kind = "5 held-out (unseen)" if split == "test_unseen" else "20 seen"
            lines.append(f"| {split} | {by_split[split]} | {kind} |")

    def counts(values: Iterable[object]) -> str:
        return ", ".join(f"{k}: {v}" for k, v in sorted(Counter(map(str, values)).items()))

    def dist(key: str) -> str:
        return counts(r["meta"][key] for r in records)

    lines += [
        "",
        "## Composition (all splits)",
        "",
        f"- Augmentation profile: {counts(r['augment'] for r in records)}",
        f"- Intra-state: {dist('intra_state')}",
        f"- Has e-invoice QR: {dist('has_qr')}",
        f"- B2C (no buyer GSTIN): {dist('b2c')}",
        f"- GST regime: {dist('gst_regime')}",
        f"- Pages: {dist('n_pages')}",
        f"- Line items: min {min(r['meta']['n_lines'] for r in records)},"
        f" max {max(r['meta']['n_lines'] for r in records)}",
        "",
        "## How labels are made",
        "",
        "The `GSTInvoice` JSON in `manifest.jsonl` (`label`) is the exact data the template"
        " rendered, so labels are correct by construction. Each document also passed every"
        " deterministic GST validator, and its PDF text contained the GSTINs, invoice number,"
        " taxable total and grand total.",
        "",
        "## Files",
        "",
        "- `manifest.jsonl`: one record per document (`images` = model input after augmentation,"
        " `clean_images` = un-augmented renders, `image_sha256` for leakage checks).",
        "- `<split>/<id>.pdf`, `<split>/<id>_p<n>.jpg` (300 dpi),"
        " `<split>/<id>_p<n>.<profile>.jpg`.",
        "",
        "## Known gaps",
        "",
        "- No handwritten-only bills, credit notes, export invoices or reverse-charge invoices.",
        "- Fonts and layouts are synthetic approximations of real Indian invoices.",
        "- GST rates are approximate per item and period (see `synth/catalog.py`); not tax advice.",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--out", type=Path, default=Path("../data/synth"))
    ap.add_argument("--seed", type=int, default=20261020)
    ap.add_argument("--train", type=int, default=2000)
    ap.add_argument("--val", type=int, default=200)
    ap.add_argument("--test-seen", type=int, default=200)
    ap.add_argument("--test-unseen", type=int, default=300)
    ap.add_argument("--workers", type=int, default=max(1, mp.cpu_count() - 2))
    args = ap.parse_args()
    args.out = args.out.resolve()

    args.out.mkdir(parents=True, exist_ok=True)
    tasks = [
        (split, i, args.seed, str(args.out))
        for split, n in [
            ("train", args.train),
            ("val", args.val),
            ("test_seen", args.test_seen),
            ("test_unseen", args.test_unseen),
        ]
        for i in range(n)
    ]
    started = time.time()
    records: list[dict[str, Any]] = []
    with mp.get_context("spawn").Pool(args.workers, initializer=_init_worker) as pool:
        for k, rec in enumerate(pool.imap(build_one, tasks, chunksize=4), start=1):
            records.append(rec)
            if k % 100 == 0 or k == len(tasks):
                rate = k / (time.time() - started)
                print(f"{k}/{len(tasks)} docs ({rate:.1f}/s)", file=sys.stderr)
    with (args.out / "manifest.jsonl").open("w") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False, sort_keys=True) + "\n")
    (args.out / "DATASET.md").write_text(dataset_card(records, args))
    print(f"Wrote {len(records)} documents to {args.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
