"""Signed e-invoice QR: decode the IRP's JWT payload and compare it with the extracted invoice.

Payload field names are from the decoded sample ``SignedQRCode`` in NIC's Generate IRN API
docs (https://einv-apisandbox.nic.in/version1.03/generate-irn.html, retrieved 2026-10-20):
the JWT claims are ``{"data": "<JSON string>", "iss": "NIC"}`` and ``data`` holds SellerGstin,
BuyerGstin, DocNo, DocTyp, DocDt (dd/mm/yyyy), TotInvVal, ItemCnt, MainHsnCode and Irn.
Production QRs also carry IrnDt ("yyyy-MM-dd HH:mm:ss"), so it is optional here.

The signature is not verified (stretch goal): a match means "payload matches", nothing more.
"""

import base64
import binascii
import json
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

import zxingcpp
from PIL.Image import Image
from pydantic import BaseModel

from app.schemas.gst_invoice import GSTInvoice
from app.validators.checks import Check, Severity, failed, passed

IRN_RE = re.compile(r"^[0-9a-f]{64}$")
TOL = Decimal(1)
_QR = zxingcpp.BarcodeFormats(zxingcpp.BarcodeFormat.QRCode)


class QrPayload(BaseModel):
    seller_gstin: str
    buyer_gstin: str | None
    doc_no: str
    doc_type: str | None
    doc_date: date
    total_value: Decimal
    item_count: int | None
    main_hsn: str | None
    irn: str
    irn_date: datetime | None


def _b64(part: str) -> bytes:
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def decode(token: str) -> QrPayload | None:
    """Parse a signed-QR JWT. Returns None for anything that isn't an e-invoice QR."""
    parts = token.strip().split(".")
    if len(parts) != 3:
        return None
    try:
        claims = json.loads(_b64(parts[1]))
        d = json.loads(claims["data"]) if isinstance(claims.get("data"), str) else claims["data"]
        irn_dt = d.get("IrnDt")
        buyer = d.get("BuyerGstin")
        return QrPayload(
            seller_gstin=d["SellerGstin"],
            buyer_gstin=None if buyer in (None, "", "URP") else buyer,
            doc_no=d["DocNo"],
            doc_type=d.get("DocTyp"),
            doc_date=datetime.strptime(d["DocDt"], "%d/%m/%Y").date(),
            total_value=Decimal(str(d["TotInvVal"])),
            item_count=d.get("ItemCnt"),
            main_hsn=d.get("MainHsnCode"),
            irn=d["Irn"],
            irn_date=datetime.strptime(irn_dt, "%Y-%m-%d %H:%M:%S") if irn_dt else None,
        )
    except ValueError, KeyError, TypeError, binascii.Error, InvalidOperation:
        return None


def find_in_images(images: list[Image]) -> QrPayload | None:
    """Scan page images for the first QR code that decodes as a signed e-invoice payload."""
    for image in images:
        for barcode in zxingcpp.read_barcodes(image, formats=_QR):
            if payload := decode(barcode.text):
                return payload
    return None


def check_irn_format(irn: str | None) -> list[Check]:
    if irn is None:
        return []
    if IRN_RE.match(irn.strip().lower()):
        return [passed("irn.format", "irn", "IRN is 64 hex characters")]
    return [failed("irn.format", "irn", "An IRN is a 64-character hexadecimal SHA-256 hash.")]


def _norm(s: str | None) -> str:
    return re.sub(r"\s+", "", s or "").upper()


def check(inv: GSTInvoice, qr: QrPayload) -> list[Check]:
    out: list[Check] = []

    def compare(code: str, field: str, ok: bool, label: str, got: object, want: object) -> None:
        if ok:
            out.append(passed(code, field, f"{label} matches the e-invoice QR"))
        else:
            out.append(failed(code, field, f"{label} is {got} but the signed QR says {want}."))

    compare(
        "qr.seller_gstin",
        "supplier.gstin",
        _norm(inv.supplier.gstin) == _norm(qr.seller_gstin),
        "Supplier GSTIN",
        inv.supplier.gstin,
        qr.seller_gstin,
    )
    if qr.buyer_gstin:
        compare(
            "qr.buyer_gstin",
            "buyer.gstin",
            _norm(inv.buyer.gstin) == _norm(qr.buyer_gstin),
            "Buyer GSTIN",
            inv.buyer.gstin,
            qr.buyer_gstin,
        )
    compare(
        "qr.doc_no",
        "invoice_number",
        _norm(inv.invoice_number) == _norm(qr.doc_no),
        "Invoice number",
        inv.invoice_number,
        qr.doc_no,
    )
    compare(
        "qr.doc_date",
        "invoice_date",
        inv.invoice_date == qr.doc_date,
        "Invoice date",
        inv.invoice_date,
        qr.doc_date,
    )
    compare(
        "qr.total",
        "grand_total",
        abs(inv.grand_total - qr.total_value) <= TOL,
        "Grand total",
        inv.grand_total,
        qr.total_value,
    )
    if inv.irn is None:
        out.append(
            failed("qr.irn", "irn", f"No IRN extracted; the QR has {qr.irn}.", Severity.warning)
        )
    else:
        compare("qr.irn", "irn", inv.irn.strip().lower() == qr.irn.lower(), "IRN", inv.irn, qr.irn)
    if qr.irn_date and qr.irn_date.date() < inv.invoice_date:
        out.append(
            failed(
                "qr.irn_date",
                "invoice_date",
                f"The IRN was generated on {qr.irn_date.date()}, before the invoice date "
                f"{inv.invoice_date}.",
            )
        )
    if qr.item_count is not None and qr.item_count != len(inv.line_items):
        out.append(
            failed(
                "qr.item_count",
                "line_items",
                f"{len(inv.line_items)} line items extracted; the QR says {qr.item_count}.",
                Severity.warning,
            )
        )
    return out
