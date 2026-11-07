"""What an extraction backend returns: the GST schema with every leaf nullable.

Models may leave a field null when it is not printed or not readable; `to_invoice` turns a draft
into a `GSTInvoice` (or reports which required fields are missing). The same JSON schema drives
Claude/Azure structured outputs, vLLM guided decoding and the fine-tuning targets.
"""

from datetime import date
from decimal import Decimal
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, WithJsonSchema

from app.schemas.gst_invoice import GSTInvoice
from app.validators.checks import Check, failed

# Models emit plain JSON numbers (validation schema); parsing keeps them as Decimal, and API
# responses serialise them as exact decimal strings.
Num = Annotated[Decimal, WithJsonSchema({"type": "number"}, mode="validation")]


class _Draft(BaseModel):
    # Every field is required-but-nullable: strict structured-output modes (Azure, vLLM) need
    # every property listed in `required`, and null is how a model says "not printed".
    model_config = ConfigDict(extra="forbid")


class DraftParty(_Draft):
    name: str | None
    gstin: str | None
    address: str | None
    state_code: str | None = Field(description="2-digit GST state code")


class DraftLineItem(_Draft):
    description: str | None
    hsn_sac: str | None
    quantity: Num | None
    unit: str | None
    rate: Num | None
    discount: Num | None
    taxable_value: Num | None
    gst_rate: Num | None = Field(description="GST rate in percent, e.g. 18")
    cgst: Num | None
    sgst: Num | None
    igst: Num | None
    cess: Num | None


class DraftInvoice(_Draft):
    supplier: DraftParty
    buyer: DraftParty
    invoice_number: str | None
    invoice_date: date | None
    place_of_supply: str | None = Field(description='"NN-State Name", e.g. "29-Karnataka"')
    reverse_charge: bool | None
    irn: str | None = Field(description="64-character e-invoice IRN, lowercase hex")
    line_items: list[DraftLineItem]
    total_taxable: Num | None
    total_cgst: Num | None
    total_sgst: Num | None
    total_igst: Num | None
    total_cess: Num | None
    round_off: Num | None
    grand_total: Num | None
    amount_in_words: str | None


class Extraction(_Draft):
    invoice: DraftInvoice
    uncertain_fields: list[str] = Field(
        description="Dotted paths of fields you could not read confidently, e.g. supplier.gstin"
    )


_ZERO_DEFAULTS = {"cgst", "sgst", "igst", "cess"}
_TOTAL_DEFAULTS = {"total_cess", "round_off"}


def _missing(errors: ValidationError) -> list[Check]:
    out = []
    for e in errors.errors():
        path = ".".join(str(p) for p in e["loc"])
        out.append(failed("schema.missing", path, f"{path} is missing or not readable."))
    return out


def to_invoice(draft: DraftInvoice) -> tuple[GSTInvoice | None, list[Check]]:
    """Fill benign defaults (absent tax = 0, no round-off), then validate required fields."""
    data: dict[str, Any] = draft.model_dump()
    for key in _TOTAL_DEFAULTS:
        if data[key] is None:
            data[key] = Decimal(0)
    if data["reverse_charge"] is None:
        data["reverse_charge"] = False
    for li in data["line_items"]:
        for key in _ZERO_DEFAULTS:
            if li[key] is None:
                li[key] = Decimal(0)
    if not data["line_items"]:
        return None, [failed("schema.missing", "line_items", "No line items were extracted.")]
    try:
        return GSTInvoice.model_validate(data), []
    except ValidationError as e:
        return None, _missing(e)


def from_invoice(inv: GSTInvoice) -> DraftInvoice:
    return DraftInvoice.model_validate(inv.model_dump())


def empty_draft() -> DraftInvoice:
    blank_party = DraftParty(name=None, gstin=None, address=None, state_code=None)
    return DraftInvoice(
        supplier=blank_party,
        buyer=blank_party,
        invoice_number=None,
        invoice_date=None,
        place_of_supply=None,
        reverse_charge=None,
        irn=None,
        line_items=[],
        total_taxable=None,
        total_cgst=None,
        total_sgst=None,
        total_igst=None,
        total_cess=None,
        round_off=None,
        grand_total=None,
        amount_in_words=None,
    )
