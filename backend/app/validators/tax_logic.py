"""Intra-state supplies carry CGST + SGST; inter-state supplies carry IGST."""

from decimal import Decimal

from app.schemas.gst_invoice import GSTInvoice
from app.validators.checks import Check, Severity, failed, passed
from app.validators.state_codes import EXPORT_CODES, state_code_from_text

TOL = Decimal(1)


def supplier_state(inv: GSTInvoice) -> str | None:
    s = inv.supplier
    return s.state_code or (s.gstin[:2] if s.gstin else None)


def place_of_supply_state(inv: GSTInvoice) -> str | None:
    b = inv.buyer
    return (
        state_code_from_text(inv.place_of_supply)
        or b.state_code
        or (b.gstin[:2] if b.gstin else None)
    )


def check(inv: GSTInvoice) -> list[Check]:
    if inv.reverse_charge:
        return [
            failed(
                "tax.reverse_charge",
                "reverse_charge",
                "Reverse charge applies: the buyer pays the tax, so CGST/SGST/IGST rules "
                "are not enforced here.",
                Severity.warning,
            )
        ]
    origin, dest = supplier_state(inv), place_of_supply_state(inv)
    if origin is None or dest is None:
        return [
            failed(
                "tax.state_unknown",
                "place_of_supply",
                "Can't tell supplier state or place of supply, so intra/inter-state isn't checked.",
                Severity.warning,
            )
        ]
    if dest in EXPORT_CODES:
        return [
            failed(
                "tax.export",
                "place_of_supply",
                "Export supply: zero-rated or IGST rules apply; not checked automatically.",
                Severity.warning,
            )
        ]
    taxed = any(li.gst_rate for li in inv.line_items) and inv.total_taxable > 0
    if origin == dest:
        out: list[Check] = []
        if inv.total_igst != 0:
            out.append(
                failed(
                    "tax.intra_igst",
                    "total_igst",
                    f"IGST is charged but supplier and place of supply are both in state {origin}. "
                    "Intra-state supplies take CGST + SGST (IGST is valid only for SEZ supplies).",
                )
            )
        if abs(inv.total_cgst - inv.total_sgst) > TOL:
            out.append(
                failed(
                    "tax.cgst_ne_sgst",
                    "total_sgst",
                    f"CGST ({inv.total_cgst}) ≠ SGST ({inv.total_sgst}) on an intra-state invoice; "
                    "they are always charged at equal rates.",
                )
            )
        if taxed and inv.total_cgst == 0 and inv.total_igst == 0:
            out.append(
                failed("tax.intra_missing", "total_cgst", "Taxable items but no CGST/SGST charged.")
            )
        return out or [passed("tax.regime", None, f"Intra-state ({origin}): CGST = SGST, no IGST")]
    out = []
    if inv.total_cgst != 0 or inv.total_sgst != 0:
        out.append(
            failed(
                "tax.inter_cgst",
                "total_cgst",
                f"CGST/SGST charged on an inter-state supply ({origin} → {dest}); expected IGST.",
            )
        )
    if taxed and inv.total_igst == 0:
        out.append(
            failed(
                "tax.inter_missing",
                "total_igst",
                f"Inter-state supply ({origin} → {dest}) with taxable items but no IGST.",
            )
        )
    return out or [passed("tax.regime", None, f"Inter-state ({origin} → {dest}): IGST only")]
