"""Build fixtures/smoke.jsonl: 50 synthetic test documents with *simulated* model responses.

The responses are the true labels with deterministic, realistic perturbations (misread GSTIN
character, swapped digits, dropped line, day/month swap), and some carry a repair response that
fixes the error. They exercise the scoring and repair code paths in CI without network calls.
The smoke run tests the code, not a model: its numbers are never reported as a benchmark.
"""

import json
import random
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent


def perturb(label: dict[str, Any], rng: random.Random) -> dict[str, Any]:
    inv = json.loads(json.dumps(label))
    kind = rng.choice(["none", "none", "gstin", "total", "line", "date", "words"])
    if kind == "gstin":
        g = inv["supplier"]["gstin"]
        inv["supplier"]["gstin"] = g[:5] + ("0" if g[5] != "0" else "O") + g[6:]
    elif kind == "total":
        inv["grand_total"] = str(round(float(inv["grand_total"]) + 9, 2))
    elif kind == "line" and len(inv["line_items"]) > 1:
        inv["line_items"].pop()
    elif kind == "date":
        y, m, d = inv["invoice_date"].split("-")
        if int(d) <= 12 and d != m:
            inv["invoice_date"] = f"{y}-{d}-{m}"
    elif kind == "words":
        inv["amount_in_words"] = None
    return {"invoice": inv, "uncertain_fields": []}


def main(dataset: Path) -> None:
    rng = random.Random(7)
    records = [json.loads(line) for line in (dataset / "manifest.jsonl").open()]
    pool = [r for r in records if r["split"] in {"test_seen", "test_unseen"}]
    rows = []
    for r in rng.sample(pool, 50):
        first = perturb(r["label"], rng)
        fixed = {"invoice": r["label"], "uncertain_fields": []} if rng.random() < 0.6 else None
        rows.append(
            {
                "id": r["id"],
                "split": r["split"],
                "augment": r["augment"],
                "label": r["label"],
                "response": first,
                "repair_response": fixed or first,
                "simulated": True,
            }
        )
    with (HERE / "fixtures" / "smoke.jsonl").open("w") as f:
        for row in rows:
            f.write(json.dumps(row, sort_keys=True) + "\n")
    print(f"wrote {len(rows)} rows")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "data" / "synth")
