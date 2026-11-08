"""Build a chat-format fine-tuning dataset from the synthetic data (+ optional reviewed invoices).

Runs in the evals environment, which has the backend (prompt and schema) installed:

    cd evals && uv run python ../training/build_dataset.py --name synth-v1
    cd evals && uv run python ../training/build_dataset.py --name flywheel-v2 \
        --flywheel ../data/flywheel/manifest.jsonl

Each record is prompt/completion in TRL's vision format: the exact system prompt the production
`vllm_vlm` backend sends, the page images, and the target `Extraction` JSON. Train/val come from
seen templates only; unseen templates and real invoices are test sets and are never written here.

Outputs:
  data/train/<name>/{train,val}.jsonl    full records (git-ignored, uploaded to the GPU box)
  data/train/<name>/dataset.json         metadata to register in dataset_versions
  training/manifests/<name>.jsonl        committed: id, split, source, image SHA-256 (no images
                                         or labels), read by evals/check_leakage.py
"""

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

from app.backends.prompt import SYSTEM_IMAGES, USER
from app.schemas.draft import DraftInvoice, Extraction

ROOT = Path(__file__).resolve().parent.parent
TRAIN_SPLITS = {"train": "train", "val": "val"}


def target_json(label: dict[str, Any]) -> str:
    """The completion the model learns: compact Extraction JSON with amounts as JSON numbers."""
    extraction = Extraction(invoice=DraftInvoice.model_validate(label), uncertain_fields=[])
    return json.dumps(
        extraction.model_dump(mode="python"),
        ensure_ascii=False,
        separators=(",", ":"),
        default=_json_default,
    )


def _json_default(v: Any) -> Any:
    from datetime import date
    from decimal import Decimal

    if isinstance(v, Decimal):
        return float(v)  # repr round-trips the 2-3 decimal places invoice amounts carry
    if isinstance(v, date):
        return v.isoformat()
    raise TypeError(type(v))


def record(row: dict[str, Any], image_root: Path, source: str) -> dict[str, Any]:
    # Paths relative to data/, so the same records work on the GPU box (train.py --data-root).
    images = [str((image_root / p).resolve().relative_to(ROOT / "data")) for p in row["images"]]
    user = [{"type": "image"} for _ in images] + [{"type": "text", "text": USER}]
    return {
        "id": row["id"],
        "images": images,
        "prompt": [
            {"role": "system", "content": [{"type": "text", "text": SYSTEM_IMAGES}]},
            {"role": "user", "content": user},
        ],
        "completion": [
            {"role": "assistant", "content": [{"type": "text", "text": target_json(row["label"])}]}
        ],
        "source": source,
    }


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--name", required=True)
    ap.add_argument("--synth", type=Path, default=ROOT / "data" / "synth")
    ap.add_argument("--flywheel", type=Path, help="reviewed-invoice manifest (images next to it)")
    ap.add_argument("--max-train", type=int, default=None)
    args = ap.parse_args()

    out = ROOT / "data" / "train" / args.name
    out.mkdir(parents=True, exist_ok=True)
    rows = [json.loads(line) for line in (args.synth / "manifest.jsonl").open()]
    splits: dict[str, list[dict[str, Any]]] = {"train": [], "val": []}
    manifest: list[dict[str, Any]] = []
    for r in rows:
        if r["split"] not in TRAIN_SPLITS:
            continue  # test_seen / test_unseen stay out of training entirely
        splits[TRAIN_SPLITS[r["split"]]].append(record(r, args.synth, "synthetic"))
        manifest.append(
            {
                "id": r["id"],
                "split": r["split"],
                "source": "synthetic",
                "image_sha256": r["image_sha256"],
            }
        )
    if args.flywheel:
        # Real test invoices are labelled in the same review UI, so they reach the flywheel export
        # too. Drop them here; the uploaded file's hash also goes in the manifest so
        # evals/check_leakage.py can catch any that slip through.
        real_file = ROOT / "evals" / "real_hashes.txt"
        real = set(real_file.read_text().split()) if real_file.exists() else set()
        skipped = 0
        for line in args.flywheel.open():
            r = json.loads(line)
            r["images"] = r["pages"]
            hashes = [
                r["sha256"],
                *(
                    hashlib.sha256((args.flywheel.parent / p).read_bytes()).hexdigest()
                    for p in r["pages"]
                ),
            ]
            if real & set(hashes):
                skipped += 1
                continue
            splits["train"].append(record(r, args.flywheel.parent, "human_reviewed"))
            manifest.append(
                {
                    "id": r["id"],
                    "split": "train",
                    "source": "human_reviewed",
                    "image_sha256": hashes,
                }
            )
        print(f"flywheel: skipped {skipped} real test invoice(s)")
    if args.max_train:
        splits["train"] = splits["train"][: args.max_train]
    for split, recs in splits.items():
        with (out / f"{split}.jsonl").open("w") as f:
            for rec in recs:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    body = "".join(json.dumps(m, sort_keys=True) + "\n" for m in manifest)
    (Path(__file__).parent / "manifests" / f"{args.name}.jsonl").write_text(body)
    meta = {
        "name": args.name,
        "n_train": len(splits["train"]),
        "n_val": len(splits["val"]),
        "n_test": 0,
        "manifest_sha": hashlib.sha256(body.encode()).hexdigest(),
        "source_breakdown": dict(Counter(r["source"] for r in splits["train"] + splits["val"])),
    }
    (out / "dataset.json").write_text(json.dumps(meta, indent=1))
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()
