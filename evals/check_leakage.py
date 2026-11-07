"""CI guard: fail if any real test page appears in a training manifest.

Training manifests (training/manifests/*.jsonl, written by training/build_dataset.py) list the
SHA-256 of every image a model was trained on; evals/real_hashes.txt lists the real test pages.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent


def main() -> int:
    real_file = ROOT / "evals" / "real_hashes.txt"
    real = set(real_file.read_text().split()) if real_file.exists() else set()
    leaks = []
    manifests = sorted((ROOT / "training" / "manifests").glob("*.jsonl"))
    for manifest in manifests:
        for n, line in enumerate(manifest.open(), start=1):
            row = json.loads(line)
            overlap = real & set(row.get("image_sha256", []))
            if (
                overlap
                or row.get("split") == "real"
                or (row.get("synthetic") is False and row.get("source") == "real_test")
            ):
                leaks.append(f"{manifest.name}:{n} ({row.get('id')})")
    if leaks:
        print("Real test invoices found in training manifests:\n  " + "\n  ".join(leaks))
        return 1
    print(f"No leakage: {len(real)} real test pages vs {len(manifests)} training manifest(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
