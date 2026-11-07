import copy
import json
from pathlib import Path
from typing import Any

from metrics import Aggregate, normalize, score_document

GOLD: dict[str, Any] = {
    "supplier": {"name": "Sai Traders Pvt. Ltd.", "gstin": "29AAICD5570D1ZK", "address": "Plot 4, MG Road, Bengaluru", "state_code": "29"},
    "buyer": {"name": "Buyer LLP", "gstin": "27AAICD5570D1ZO", "address": "Pune", "state_code": "27"},
    "invoice_number": "INV/2025-26/0042",
    "invoice_date": "2025-06-14",
    "place_of_supply": "27-Maharashtra",
    "reverse_charge": False,
    "irn": None,
    "line_items": [
        {"description": "Steel almirah", "hsn_sac": "94032010", "quantity": "2", "unit": "NOS", "rate": "12499.50", "discount": None, "taxable_value": "24999.00", "gst_rate": "18", "cgst": "0.00", "sgst": "0.00", "igst": "4499.82", "cess": "0.00"},
        {"description": "Installation service", "hsn_sac": "998729", "quantity": "1", "unit": "NOS", "rate": "1500", "discount": "100.00", "taxable_value": "1400.00", "gst_rate": "18", "cgst": "0.00", "sgst": "0.00", "igst": "252.00", "cess": "0.00"},
    ],
    "total_taxable": "26399.00", "total_cgst": "0.00", "total_sgst": "0.00", "total_igst": "4751.82",
    "total_cess": "0.00", "round_off": "0.18", "grand_total": "31151.00",
    "amount_in_words": "Rupees Thirty One Thousand One Hundred Fifty One Only",
}  # fmt: skip


def test_perfect_prediction() -> None:
    s = score_document(GOLD, GOLD)
    assert s.critical_ok
    agg = Aggregate()
    agg.add(s, {"first_pass_valid": True, "final_valid": True})
    summary = agg.summary()
    assert summary["field_f1"] == 1.0
    assert summary["line_item_f1"] == 1.0
    assert summary["doc_exact_match"] == 1.0


def test_formatting_differences_are_not_errors() -> None:
    pred = copy.deepcopy(GOLD)
    pred["grand_total"] = 31151  # number instead of string
    pred["supplier"]["gstin"] = "29aaicd5570d1zk"
    pred["place_of_supply"] = "Maharashtra (27)"
    pred["supplier"]["name"] = "SAI TRADERS PVT LTD"
    pred["line_items"][0]["discount"] = "0.00"  # zero discount == no discount
    pred["line_items"].reverse()  # matching is order-independent
    s = score_document(GOLD, pred)
    assert s.critical_ok
    assert all(g == p for g, p in s.fields.values())
    assert all(g == p for pairs in s.lines.values() for g, p in pairs)


def test_errors_are_counted() -> None:
    pred = copy.deepcopy(GOLD)
    pred["buyer"]["gstin"] = "27AAICD557OD1ZO"
    pred["line_items"].pop()
    s = score_document(GOLD, pred)
    assert not s.critical_ok
    assert s.unmatched_gold_lines == 1
    agg = Aggregate()
    agg.add(s, {})
    out = agg.summary()
    assert out["per_field_f1"]["buyer.gstin"] == 0.0
    assert out["line_item_f1"] < 1.0


def test_missing_prediction_scores_zero() -> None:
    s = score_document(GOLD, None)
    assert not s.critical_ok
    assert s.unmatched_gold_lines == 2


def test_normalize() -> None:
    assert str(normalize("grand_total", "1,234.5".replace(",", ""))) == "1234.50"
    assert normalize("invoice_date", "2025-06-14") == "2025-06-14"
    assert normalize("buyer.state_code", "7") == "07"


def test_smoke_fixture_is_marked_simulated() -> None:
    path = Path(__file__).parent.parent / "fixtures" / "smoke.jsonl"
    rows = [json.loads(line) for line in path.open()]
    assert len(rows) == 50
    assert all(r["simulated"] for r in rows)
