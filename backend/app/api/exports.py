import csv
import io
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import select

from app.api.common import latest_extractions, latest_reviews, owned_document
from app.deps import DB, CurrentUser
from app.models import Document, DocumentStatus
from app.schemas.api import ExportFormat
from app.schemas.draft import DraftInvoice, to_invoice
from app.schemas.gst_invoice import GSTInvoice

router = APIRouter(prefix="/exports", tags=["exports"])

CSV_COLUMNS = [
    "invoice_number", "invoice_date", "supplier_name", "supplier_gstin", "buyer_name",
    "buyer_gstin", "place_of_supply", "reverse_charge", "irn", "line_no", "description",
    "hsn_sac", "quantity", "unit", "rate", "discount", "taxable_value", "gst_rate", "cgst",
    "sgst", "igst", "cess", "total_taxable", "total_cgst", "total_sgst", "total_igst",
    "total_cess", "round_off", "grand_total",
]  # fmt: skip


async def approved_invoices(db: Any, docs: list[Document]) -> list[tuple[Document, GSTInvoice]]:
    """Approved data only: the reviewer's correction, or the auto-approved extraction."""
    approved = [d for d in docs if d.status == DocumentStatus.approved]
    ext = await latest_extractions(db, [d.id for d in approved])
    rev = await latest_reviews(db, [e.id for e in ext.values()])
    out = []
    for d in approved:
        e = ext.get(d.id)
        if e is None:
            continue
        r = rev.get(e.id)
        if r is not None:
            out.append((d, GSTInvoice.model_validate(r.corrected["invoice"])))
            continue
        inv, _ = to_invoice(DraftInvoice.model_validate(e.output))
        if inv is not None:
            out.append((d, inv))
    return out


def _cell(value: object) -> object:
    """Neutralise spreadsheet formulas in text that came from the document (CSV injection)."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def _csv(invoices: list[GSTInvoice]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=CSV_COLUMNS)
    w.writeheader()
    for inv in invoices:
        head = {
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.isoformat(),
            "supplier_name": inv.supplier.name,
            "supplier_gstin": inv.supplier.gstin,
            "buyer_name": inv.buyer.name,
            "buyer_gstin": inv.buyer.gstin,
            "place_of_supply": inv.place_of_supply,
            "reverse_charge": inv.reverse_charge,
            "irn": inv.irn,
            "total_taxable": inv.total_taxable,
            "total_cgst": inv.total_cgst,
            "total_sgst": inv.total_sgst,
            "total_igst": inv.total_igst,
            "total_cess": inv.total_cess,
            "round_off": inv.round_off,
            "grand_total": inv.grand_total,
        }
        for n, li in enumerate(inv.line_items, start=1):
            row = {**head, "line_no": n, **li.model_dump()}
            w.writerow({k: _cell(v) for k, v in row.items()})
    return buf.getvalue()


def _respond(invoices: list[GSTInvoice], fmt: ExportFormat, name: str) -> Response:
    if fmt == "csv":
        return Response(
            _csv(invoices),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
        )
    body = "[" + ",".join(i.model_dump_json() for i in invoices) + "]"
    return Response(
        body,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{name}.json"'},
    )


@router.get("", response_class=Response)
async def export_all(
    db: DB, user: CurrentUser, format: Annotated[ExportFormat, Query()] = "csv"
) -> Response:
    docs = list(await db.scalars(select(Document).where(Document.owner_id == user.id)))
    return _respond([inv for _, inv in await approved_invoices(db, docs)], format, "invoices")


@router.get("/{document_id}", response_class=Response)
async def export_one(
    document_id: uuid.UUID,
    db: DB,
    user: CurrentUser,
    format: Annotated[ExportFormat, Query()] = "json",
) -> Response:
    doc = await owned_document(db, user, document_id)
    found = await approved_invoices(db, [doc])
    if not found:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only approved documents can be exported")
    return _respond([found[0][1]], format, f"invoice-{document_id}")
