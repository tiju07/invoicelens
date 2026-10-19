"""Build internally consistent line items and totals (used by the synthetic generator and tests)."""

from decimal import ROUND_HALF_UP, Decimal

from app.schemas.gst_invoice import LineItem

PAISE = Decimal("0.01")


def money(x: Decimal) -> Decimal:
    return x.quantize(PAISE, rounding=ROUND_HALF_UP)


def make_line(
    *,
    description: str,
    hsn_sac: str | None,
    quantity: Decimal,
    unit: str | None,
    rate: Decimal,
    gst_rate: Decimal,
    intra_state: bool,
    discount: Decimal = Decimal(0),
    cess_rate: Decimal = Decimal(0),
) -> LineItem:
    taxable = money(quantity * rate - discount)
    if intra_state:
        half = money(taxable * gst_rate / 200)
        cgst, sgst, igst = half, half, money(Decimal(0))
    else:
        cgst, sgst, igst = money(Decimal(0)), money(Decimal(0)), money(taxable * gst_rate / 100)
    return LineItem(
        description=description,
        hsn_sac=hsn_sac,
        quantity=quantity,
        unit=unit,
        rate=rate,
        discount=money(discount) if discount else None,
        taxable_value=taxable,
        gst_rate=gst_rate,
        cgst=cgst,
        sgst=sgst,
        igst=igst,
        cess=money(taxable * cess_rate / 100),
    )


def totals(lines: list[LineItem], *, round_to_rupee: bool = True) -> dict[str, Decimal]:
    t = {
        "total_taxable": sum((li.taxable_value for li in lines), Decimal(0)),
        "total_cgst": sum((li.cgst for li in lines), Decimal(0)),
        "total_sgst": sum((li.sgst for li in lines), Decimal(0)),
        "total_igst": sum((li.igst for li in lines), Decimal(0)),
        "total_cess": sum((li.cess for li in lines), Decimal(0)),
    }
    raw = sum(t.values(), Decimal(0))
    grand = raw.quantize(Decimal(1), rounding=ROUND_HALF_UP) if round_to_rupee else raw
    return {**t, "round_off": money(grand - raw), "grand_total": money(grand)}
