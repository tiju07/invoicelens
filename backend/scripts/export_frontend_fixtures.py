"""Write the data the frontend's client-side validation mirror needs, generated from the backend:

- frontend/lib/generated/state-codes.json: the NIC state master
- frontend/tests/fixtures/validation-cases.json: invoices plus the checks the server fails, so a
  Vitest parity test proves the mirror agrees with the source of truth.
"""

import json
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

from app.pipeline.validate import validate
from app.schemas.invoice_math import totals
from app.validators.state_codes import RETRIEVED, SOURCE_URL, STATE_CODES
from tests.factories import invoice

FRONTEND = Path(__file__).parent.parent.parent / "frontend"
TODAY = date(2026, 10, 20)


def cases() -> list[dict[str, Any]]:
    base = invoice()
    inter = invoice(intra=False)
    li0 = base.line_items[0]
    out: list[tuple[str, Any]] = [
        ("valid intra-state", base),
        ("valid inter-state", inter),
        ("bad supplier GSTIN checksum", base.model_copy(update={"supplier": base.supplier.model_copy(update={"gstin": "29AAICD5570D1ZA"})})),
        ("malformed buyer GSTIN", base.model_copy(update={"buyer": base.buyer.model_copy(update={"gstin": "29AAICD5570"})})),
        ("unknown state code in GSTIN", base.model_copy(update={"buyer": base.buyer.model_copy(update={"gstin": "28AAICD5570D1ZK"})})),
        ("grand total off", base.model_copy(update={"grand_total": base.grand_total + 50})),
        ("CGST differs from SGST", base.model_copy(update={"total_sgst": base.total_sgst + 10})),
        ("IGST on intra-state", invoice(intra=True, line_items=inter.line_items, **totals(inter.line_items))),
        ("line taxable wrong", base.model_copy(update={"line_items": [li0.model_copy(update={"taxable_value": Decimal("20000.00")}), base.line_items[1]]})),
        ("bad HSN", base.model_copy(update={"line_items": [li0.model_copy(update={"hsn_sac": "84A1"}), base.line_items[1]]})),
        ("future date", base.model_copy(update={"invoice_date": date(2027, 1, 1)})),
        ("pre-GST date", base.model_copy(update={"invoice_date": date(2017, 6, 30)})),
        ("reverse charge warning", inter.model_copy(update={"reverse_charge": True})),
    ]  # fmt: skip
    return [
        {
            "name": name,
            "invoice": inv.model_dump(mode="json"),
            "failed": sorted(
                f"{c.code}|{c.field}|{c.severity}"
                for c in validate(inv, today=TODAY).checks
                if not c.ok
            ),
        }
        for name, inv in out
    ]


def main() -> None:
    gen = FRONTEND / "lib" / "generated"
    gen.mkdir(parents=True, exist_ok=True)
    (gen / "state-codes.json").write_text(
        json.dumps({"source": SOURCE_URL, "retrieved": RETRIEVED, "codes": STATE_CODES}, indent=1)
        + "\n"
    )
    fixtures = FRONTEND / "tests" / "fixtures"
    fixtures.mkdir(parents=True, exist_ok=True)
    (fixtures / "validation-cases.json").write_text(
        json.dumps({"today": TODAY.isoformat(), "cases": cases()}, indent=1) + "\n"
    )


if __name__ == "__main__":
    main()
