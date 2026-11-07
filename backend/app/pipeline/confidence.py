"""Per-field confidence and the document-level score used for routing.

Signals, combined multiplicatively per field:
- the backend flagged the field as uncertain            x 0.6
- a failed validation error points at the field         x 0.3 (warning: x 0.85)
- a second backend disagrees on a critical field        x 0.4
- the signed e-invoice QR confirms the field            -> 0.99 (external evidence)
The document score is the minimum over critical fields, and 0 while any error remains.
"""

from decimal import Decimal
from typing import Any

from app.schemas.draft import DraftInvoice
from app.schemas.gst_invoice import FieldMeta, FieldSource
from app.validators.checks import Check, Severity

CRITICAL = (
    "supplier.gstin",
    "buyer.gstin",
    "invoice_number",
    "invoice_date",
    "total_taxable",
    "total_cgst",
    "total_sgst",
    "total_igst",
    "grand_total",
)
_QR_FIELDS = {
    "qr.seller_gstin": "supplier.gstin",
    "qr.buyer_gstin": "buyer.gstin",
    "qr.doc_no": "invoice_number",
    "qr.doc_date": "invoice_date",
    "qr.total": "grand_total",
    "qr.irn": "irn",
}


def leaf_paths(value: Any, prefix: str = "") -> dict[str, Any]:
    """Flatten a JSON-like value into {"supplier.gstin": ..., "line_items.0.cgst": ...}."""
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            out |= leaf_paths(v, f"{prefix}{k}.")
        return out
    if isinstance(value, list):
        out = {}
        for i, v in enumerate(value):
            out |= leaf_paths(v, f"{prefix}{i}.")
        return out
    return {prefix.rstrip("."): value}


def _affects(check_field: str | None, path: str) -> bool:
    return check_field is not None and (path == check_field or path.startswith(check_field + "."))


def disagreements(a: DraftInvoice, b: DraftInvoice) -> set[str]:
    fa, fb = leaf_paths(a.model_dump(mode="json")), leaf_paths(b.model_dump(mode="json"))

    def norm(v: Any) -> Any:
        if isinstance(v, str):
            try:
                return Decimal(v)
            except ArithmeticError:
                return "".join(v.split()).upper()
        return v

    return {p for p in CRITICAL if norm(fa.get(p)) != norm(fb.get(p))}


def score(
    draft: DraftInvoice,
    checks: list[Check],
    uncertain: list[str],
    disagree: set[str] | None = None,
    source: FieldSource = FieldSource.model,
) -> tuple[dict[str, FieldMeta], float]:
    paths = leaf_paths(draft.model_dump(mode="json"))
    qr_confirmed = {_QR_FIELDS[c.code] for c in checks if c.ok and c.code in _QR_FIELDS}
    meta: dict[str, FieldMeta] = {}
    for path, value in paths.items():
        conf = 1.0 if value is not None else 0.5
        if any(_affects(u, path) for u in uncertain):
            conf *= 0.6
        for c in checks:
            if not c.ok and _affects(c.field, path):
                conf *= 0.3 if c.severity == Severity.error else 0.85
        if disagree and path in disagree:
            conf *= 0.4
        if path in qr_confirmed:
            conf = 0.99
        meta[path] = FieldMeta(confidence=round(conf, 3), source=source)
    has_error = any(not c.ok and c.severity == Severity.error for c in checks)
    doc = 0.0 if has_error else min((meta[p].confidence or 0.0) for p in CRITICAL if p in meta)
    if "invoice" in uncertain:
        doc = 0.0
    return meta, round(doc, 3)
