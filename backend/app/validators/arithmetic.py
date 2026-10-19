"""Line and total arithmetic, each within ±₹1 to allow for rounding."""

from decimal import Decimal

from app.schemas.gst_invoice import GSTInvoice, LineItem
from app.validators.checks import Check, Severity, failed, passed

TOL = Decimal(1)
_HUNDRED = Decimal(100)


def _close(a: Decimal, b: Decimal) -> bool:
    return abs(a - b) <= TOL


def _line(i: int, li: LineItem) -> list[Check]:
    p = f"line_items.{i}"
    out: list[Check] = []
    if li.quantity is not None and li.rate is not None:
        expected = li.quantity * li.rate - (li.discount or 0)
        if _close(expected, li.taxable_value):
            out.append(passed("arith.line_taxable", f"{p}.taxable_value", "qty × rate − discount"))
        else:
            out.append(
                failed(
                    "arith.line_taxable",
                    f"{p}.taxable_value",
                    f"Line {i + 1}: {li.quantity} × {li.rate} − {li.discount or 0} = "
                    f"{expected:.2f}, but taxable value is {li.taxable_value}.",
                )
            )
    if li.gst_rate is None:
        return out
    tax = li.taxable_value * li.gst_rate / _HUNDRED
    if li.igst:
        pairs = [("igst", li.igst, tax)]
    elif li.cgst or li.sgst:
        pairs = [("cgst", li.cgst, tax / 2), ("sgst", li.sgst, tax / 2)]
    elif tax > TOL:
        return [
            *out,
            failed(
                "arith.line_tax_missing",
                f"{p}.gst_rate",
                f"Line {i + 1} is taxed at {li.gst_rate}% but no CGST/SGST/IGST is shown.",
            ),
        ]
    else:
        return out
    for name, got, want in pairs:
        if _close(got, want):
            out.append(passed("arith.line_tax", f"{p}.{name}", f"{name.upper()} = taxable × rate"))
        else:
            out.append(
                failed(
                    "arith.line_tax",
                    f"{p}.{name}",
                    f"Line {i + 1}: {name.upper()} is {got} but {li.taxable_value} × "
                    f"{li.gst_rate}%{' ÷ 2' if name != 'igst' else ''} = {want:.2f}.",
                )
            )
    return out


def check(inv: GSTInvoice) -> list[Check]:
    out = [c for i, li in enumerate(inv.line_items) for c in _line(i, li)]
    for field, total, attr in [
        ("total_taxable", inv.total_taxable, "taxable_value"),
        ("total_cgst", inv.total_cgst, "cgst"),
        ("total_sgst", inv.total_sgst, "sgst"),
        ("total_igst", inv.total_igst, "igst"),
        ("total_cess", inv.total_cess, "cess"),
    ]:
        s = sum((getattr(li, attr) for li in inv.line_items), Decimal(0))
        if _close(s, total):
            out.append(passed("arith.sum", field, f"{field} equals the sum of line items"))
        else:
            out.append(
                failed("arith.sum", field, f"{field} is {total} but the line items add up to {s}.")
            )
    expected = (
        inv.total_taxable
        + inv.total_cgst
        + inv.total_sgst
        + inv.total_igst
        + inv.total_cess
        + inv.round_off
    )
    if _close(expected, inv.grand_total):
        out.append(passed("arith.grand_total", "grand_total", "taxable + taxes + round-off"))
    else:
        out.append(
            failed(
                "arith.grand_total",
                "grand_total",
                f"Grand total is {inv.grand_total} but taxable + taxes + cess + round-off "
                f"= {expected}.",
            )
        )
    if abs(inv.round_off) > TOL:
        out.append(
            failed(
                "arith.round_off",
                "round_off",
                f"Round-off of {inv.round_off} is more than ₹1.",
                Severity.warning,
            )
        )
    return out
