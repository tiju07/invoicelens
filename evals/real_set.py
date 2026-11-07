"""Register redacted real invoices as the real test set (test only, never training).

    # 1. redact:   cd backend && uv run python -m scripts.redact inv.pdf --out ../data/real/inv-001
    # 2. label:    upload data/real/inv-001/page-*.png as the owner, review, approve, then
    #              download the JSON export to data/real/inv-001/label.json
    # 3. register: uv run python real_set.py

Writes data/real/manifest.jsonl (local only; data/ is git-ignored) and evals/real_hashes.txt
(committed: SHA-256 of each redacted page, so CI can prove none of them is ever trained on).
"""

import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
REAL = HERE.parent / "data" / "real"
HASHES = HERE / "real_hashes.txt"


def main() -> None:
    rows, hashes = [], []
    for doc in sorted(p for p in REAL.iterdir() if p.is_dir()) if REAL.exists() else []:
        pages = sorted(doc.glob("page-*.png"), key=lambda p: int(p.stem.split("-")[1]))
        label_path = doc / "label.json"
        if not pages or not label_path.exists():
            print(f"skipping {doc.name}: needs page-*.png and label.json", file=sys.stderr)
            continue
        label = json.loads(label_path.read_text())
        label = label[0] if isinstance(label, list) else label  # the app exports a list
        page_hashes = [hashlib.sha256(p.read_bytes()).hexdigest() for p in pages]
        hashes += page_hashes
        rows.append(
            {
                "id": f"real-{doc.name}",
                "split": "real",
                "augment": "real",
                "images": [str(p.relative_to(REAL)) for p in pages],
                "image_sha256": page_hashes,
                "label": label,
                "synthetic": False,
            }
        )
    REAL.mkdir(parents=True, exist_ok=True)
    with (REAL / "manifest.jsonl").open("w") as f:
        for r in rows:
            f.write(json.dumps(r, sort_keys=True) + "\n")
    HASHES.write_text("".join(f"{h}\n" for h in sorted(hashes)))
    print(f"{len(rows)} real invoices registered; {len(hashes)} page hashes in {HASHES.name}")


if __name__ == "__main__":
    main()
