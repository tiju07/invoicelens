import json
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "training"))

from app.schemas.draft import DraftLineItem, Extraction, empty_draft
from build_dataset import target_json

LINE = dict.fromkeys(DraftLineItem.model_fields) | {
    "description": "LED TV",
    "quantity": "7",
    "taxable_value": "197995.00",
}
LABEL = empty_draft().model_dump(mode="json") | {
    "invoice_number": "LC-01047",
    "invoice_date": "2023-05-28",
    "grand_total": "453119.10",
    "line_items": [LINE],
}


def test_target_is_compact_extraction_json_with_numeric_amounts() -> None:
    text = target_json(LABEL)
    raw = json.loads(text)
    assert raw["uncertain_fields"] == []
    assert raw["invoice"]["grand_total"] == 453119.1  # a JSON number, as guided decoding emits
    assert raw["invoice"]["invoice_date"] == "2023-05-28"
    assert ", " not in text
    parsed = Extraction.model_validate_json(text)
    assert parsed.invoice.grand_total == Decimal("453119.10")
    assert parsed.invoice.line_items[0].taxable_value == Decimal("197995.00")
