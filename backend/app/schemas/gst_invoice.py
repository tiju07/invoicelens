"""GST invoice schema: the single source of truth for API, validators, training targets and UI."""

from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

# Money and quantities are Decimal end to end; JSON carries them as strings so nothing is lost
# to float rounding between the model, the validators and the database.
Money = Annotated[Decimal, Field(max_digits=14, decimal_places=2)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Party(_Model):
    name: str
    gstin: str | None = None
    address: str | None = None
    state_code: str | None = Field(None, description="2-digit GST state code")


class LineItem(_Model):
    description: str
    hsn_sac: str | None = None
    quantity: Decimal | None = None
    unit: str | None = None
    rate: Decimal | None = None
    discount: Money | None = None
    taxable_value: Money
    gst_rate: Decimal | None = Field(None, description="GST rate in percent, e.g. 18")
    cgst: Money = Decimal(0)
    sgst: Money = Decimal(0)
    igst: Money = Decimal(0)
    cess: Money = Decimal(0)


class GSTInvoice(_Model):
    supplier: Party
    buyer: Party
    invoice_number: str
    invoice_date: date
    place_of_supply: str | None = None
    reverse_charge: bool = False
    irn: str | None = Field(None, description="64-hex e-invoice IRN when present")
    line_items: list[LineItem]
    total_taxable: Money
    total_cgst: Money
    total_sgst: Money
    total_igst: Money
    total_cess: Money = Decimal(0)
    round_off: Money = Decimal(0)
    grand_total: Money
    amount_in_words: str | None = None


class FieldSource(StrEnum):
    model = "model"
    repair = "repair"
    human = "human"


class FieldMeta(_Model):
    """Extraction metadata for one field, keyed by dotted path such as ``line_items.0.igst``."""

    confidence: float | None = Field(None, ge=0, le=1)
    source: FieldSource = FieldSource.model
    bbox: tuple[float, float, float, float] | None = Field(
        None, description="Normalised [x0, y0, x1, y1] on the source page, when the backend grounds"
    )
    page: int | None = None
