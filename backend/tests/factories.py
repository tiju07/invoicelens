from datetime import date
from decimal import Decimal

from app.schemas.gst_invoice import GSTInvoice, LineItem, Party
from app.schemas.invoice_math import make_line, totals

# Published by DSP Asset Managers on its own site (https://www.dspim.com/gst).
KA_GSTIN = "29AAICD5570D1ZK"
MH_GSTIN = "27AAICD5570D1ZO"
KA_BUYER = "29AAFCM4071R1ZR"  # MathWorks India, see test_validators.py


def lines(intra: bool) -> list[LineItem]:
    return [
        make_line(
            description="Steel almirah",
            hsn_sac="94032010",
            quantity=Decimal(2),
            unit="NOS",
            rate=Decimal("12499.50"),
            gst_rate=Decimal(18),
            intra_state=intra,
        ),
        make_line(
            description="Installation service",
            hsn_sac="998729",
            quantity=Decimal(1),
            unit="NOS",
            rate=Decimal(1500),
            gst_rate=Decimal(18),
            intra_state=intra,
            discount=Decimal(100),
        ),
    ]


def invoice(intra: bool = True, **overrides: object) -> GSTInvoice:
    items = lines(intra)
    data: dict[str, object] = {
        "supplier": Party(name="Supplier Pvt Ltd", gstin=KA_GSTIN, state_code="29"),
        "buyer": Party(name="Buyer Ltd", gstin=KA_BUYER if intra else MH_GSTIN),
        "invoice_number": "INV/2025-26/0042",
        "invoice_date": date(2025, 6, 14),
        "place_of_supply": "29-Karnataka" if intra else "27-Maharashtra",
        "line_items": items,
        **totals(items),
    }
    data.update(overrides)
    return GSTInvoice.model_validate(data)
