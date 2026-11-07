"""Pick demo samples from the synthetic dataset into app/samples/ (run after `make synth`).

    uv run python -m scripts.build_samples ../data/synth

Some samples carry a scripted first-pass misread for the fake backend, so the keyless demo shows
the validators catching an error and the repair loop fixing it.
"""

import json
import shutil
import sys
from pathlib import Path
from typing import Any

from PIL import Image

from app.backends.fake import SAMPLES_DIR, dhash
from app.pipeline.render import render

TITLES = {
    "clean": "Clean PDF",
    "scan": "Office scan",
    "photocopy": "Photocopy",
    "phone": "Phone photo",
    "stained": "Coffee-stained copy",
    "low_light": "Low-light photo",
}


def misreads(label: dict[str, Any], kind: str) -> dict[str, Any]:
    """Realistic OCR-style mistakes that a validator can catch."""
    if kind == "gstin":
        g = label["supplier"]["gstin"]
        return {"supplier.gstin": g[:14] + ("A" if g[14] != "A" else "B")}
    if kind == "total":
        t = label["grand_total"]
        whole, frac = t.split(".")
        swapped = (
            whole[:-2] + whole[-1] + whole[-2]
            if len(whole) > 2 and whole[-1] != whole[-2]
            else str(int(whole) + 90)
        )
        return {"grand_total": f"{swapped}.{frac}"}
    if kind == "line":
        v = label["line_items"][0]["taxable_value"]
        return {
            "line_items.0.taxable_value": v.replace("8", "3", 1)
            if "8" in v
            else str(float(v) + 100)
        }
    if kind == "sgst":
        return {"total_sgst": str(round(float(label["total_sgst"]) + 18, 2))}
    return {}


def main(dataset: Path) -> None:
    records = [json.loads(line) for line in (dataset / "manifest.jsonl").open()]
    picks: list[dict[str, Any]] = []
    seen: set[str] = set()
    wanted_profiles = [
        "clean",
        "clean",
        "scan",
        "phone",
        "photocopy",
        "stained",
        "clean",
        "phone",
        "low_light",
        "scan",
        "clean",
        "clean",
    ]
    for profile in wanted_profiles:
        for r in records:
            if r["split"] not in {"test_seen", "test_unseen"} or r["template"] in seen:
                continue
            if r["augment"] != profile or r["meta"]["n_pages"] != 1 or r["meta"]["n_lines"] > 8:
                continue
            picks.append(r)
            seen.add(r["template"])
            break
    # (first-pass misread fixed by repair, misread that survives repair and needs a human)
    script = [("gstin", ""), ("", ""), ("total", ""), ("", ""), ("line", ""), ("", ""),
              ("", "sgst"), ("", ""), ("", ""), ("", ""), ("", "total"), ("", "")]  # fmt: skip
    if SAMPLES_DIR.exists():
        shutil.rmtree(SAMPLES_DIR)
    (SAMPLES_DIR / "files").mkdir(parents=True)
    (SAMPLES_DIR / "thumbs").mkdir()
    registry = []
    for i, (r, (kind, persistent)) in enumerate(zip(picks, script, strict=False), start=1):
        sid = f"sample-{i:02d}"
        src = dataset / (r["pdf"] if r["augment"] == "clean" else r["images"][0])
        ext = src.suffix
        shutil.copy(src, SAMPLES_DIR / "files" / f"{sid}{ext}")
        thumb = Image.open(dataset / r["images"][0]).convert("RGB")
        thumb.thumbnail((360, 520))
        thumb.save(SAMPLES_DIR / "thumbs" / f"{sid}.jpg", quality=80)
        page1 = render(src.read_bytes())[0].image
        inv = r["label"]
        registry.append(
            {
                "id": sid,
                "title": f"{TITLES[r['augment']]}: {inv['supplier']['name']}",
                "description": f"{len(inv['line_items'])} line item"
                + ("s, " if len(inv["line_items"]) != 1 else ", ")
                + ("intra-state" if r["meta"]["intra_state"] else "inter-state")
                + (", signed e-invoice QR" if r["meta"]["has_qr"] else ""),
                "template": r["template"],
                "pages": r["meta"]["n_pages"],
                "file": f"files/{sid}{ext}",
                "filename": f"{sid}-{r['template']}{ext}",
                "thumbnail": f"thumbs/{sid}.jpg",
                "dhash": f"{dhash(page1):016x}",
                "label": inv,
                "first_pass_misreads": misreads(inv, kind),
                "persistent_misreads": misreads(inv, persistent),
                "synthetic": True,
            }
        )
    (SAMPLES_DIR / "samples.json").write_text(json.dumps(registry, indent=1, ensure_ascii=False))
    print(f"Wrote {len(registry)} samples to {SAMPLES_DIR}")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "../data/synth"))
