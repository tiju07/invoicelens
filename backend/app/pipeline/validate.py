from datetime import date, datetime
from zoneinfo import ZoneInfo

from pydantic import BaseModel

from app.schemas.gst_invoice import GSTInvoice
from app.validators import arithmetic, dates, einvoice_qr, gstin, hsn, tax_logic
from app.validators.checks import Check, Severity

IST = ZoneInfo("Asia/Kolkata")


class ValidationReport(BaseModel):
    checks: list[Check]
    qr_found: bool = False

    @property
    def errors(self) -> list[Check]:
        return [c for c in self.checks if not c.ok and c.severity == Severity.error]

    @property
    def ok(self) -> bool:
        return not self.errors


def validate(
    inv: GSTInvoice, qr: einvoice_qr.QrPayload | None = None, today: date | None = None
) -> ValidationReport:
    """Run every deterministic check. Validators flag problems; they never change values."""
    checks = [
        *gstin.check(inv.supplier.gstin, "supplier.gstin"),
        *gstin.check(inv.buyer.gstin, "buyer.gstin"),
        *dates.check(inv.invoice_date, today or datetime.now(IST).date()),
        *(
            c
            for i, li in enumerate(inv.line_items)
            for c in hsn.check(li.hsn_sac, f"line_items.{i}.hsn_sac")
        ),
        *tax_logic.check(inv),
        *arithmetic.check(inv),
        *einvoice_qr.check_irn_format(inv.irn),
        *(einvoice_qr.check(inv, qr) if qr else []),
    ]
    return ValidationReport(checks=checks, qr_found=qr is not None)
