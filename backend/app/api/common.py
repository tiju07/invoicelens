"""Helpers shared by the API routers: ownership checks, summaries, job enqueueing, audit log."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog, Document, Extraction, Page, Review, User
from app.schemas.api import (
    DocumentDetail,
    DocumentSummary,
    ExtractionOut,
    PageOut,
    ReviewOut,
)
from app.schemas.draft import DraftInvoice
from app.schemas.gst_invoice import FieldMeta, GSTInvoice
from app.validators.checks import Check, Severity


async def owned_document(db: AsyncSession, user: User, document_id: uuid.UUID) -> Document:
    doc = await db.get(Document, document_id)
    # 404 (not 403) for other people's documents, so ids can't be probed.
    if doc is None or doc.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return doc


async def enqueue(
    request: Request, document_id: uuid.UUID, backend: str, rerun: bool = False
) -> None:
    # Job id makes the initial run idempotent; re-runs get a fresh id.
    job_id = f"process:{document_id}:{uuid.uuid7() if rerun else 'initial'}"
    await request.app.state.arq.enqueue_job(
        "process_document", str(document_id), backend, _job_id=job_id
    )


async def audit(db: AsyncSession, user: User, action: str, detail: dict[str, Any]) -> None:
    db.add(AuditLog(user_id=user.id, action=action, detail=detail))
    await db.commit()


async def latest_extractions(
    db: AsyncSession, doc_ids: list[uuid.UUID]
) -> dict[uuid.UUID, Extraction]:
    if not doc_ids:
        return {}
    rows = await db.scalars(
        select(Extraction)
        .where(Extraction.document_id.in_(doc_ids))
        .order_by(Extraction.document_id, Extraction.created_at.desc())
        .distinct(Extraction.document_id)
    )
    return {e.document_id: e for e in rows}


async def latest_reviews(
    db: AsyncSession, extraction_ids: list[uuid.UUID]
) -> dict[uuid.UUID, Review]:
    if not extraction_ids:
        return {}
    rows = await db.scalars(
        select(Review)
        .where(Review.extraction_id.in_(extraction_ids))
        .order_by(Review.extraction_id, Review.created_at.desc())
        .distinct(Review.extraction_id)
    )
    return {r.extraction_id: r for r in rows}


def _checks(raw: dict[str, Any] | None) -> list[Check]:
    return [Check.model_validate(c) for c in (raw or {}).get("checks", [])]


def extraction_out(e: Extraction) -> ExtractionOut:
    v = e.validation or {}
    return ExtractionOut(
        id=e.id,
        backend=e.backend,
        model_version=e.model_version,
        output=DraftInvoice.model_validate(e.output),
        field_meta={k: FieldMeta.model_validate(m) for k, m in (e.field_meta or {}).items()},
        checks=_checks(v),
        qr_found=bool(v.get("qr_found")),
        first_pass_errors=int(v.get("first_pass_errors", 0)),
        uncertain_fields=list(v.get("uncertain_fields", [])),
        disagreements=list(v.get("disagreements", [])),
        notes=list(v.get("notes", [])),
        repaired=e.repaired,
        confidence=e.confidence,
        input_tokens=e.input_tokens,
        output_tokens=e.output_tokens,
        cost_usd=e.cost_usd,
        latency_ms=e.latency_ms,
        created_at=e.created_at,
    )


def review_out(r: Review, approved: bool) -> ReviewOut:
    return ReviewOut(
        id=r.id,
        extraction_id=r.extraction_id,
        corrected=GSTInvoice.model_validate(r.corrected["invoice"]),
        fields_changed=r.fields_changed,
        checks=[Check.model_validate(c) for c in r.corrected.get("checks", [])],
        approved=approved,
        created_at=r.created_at,
    )


def _summary(doc: Document, e: Extraction | None, r: Review | None) -> DocumentSummary:
    s = DocumentSummary(
        id=doc.id,
        filename=doc.filename,
        source=doc.source,
        status=doc.status,
        pages=doc.pages,
        created_at=doc.created_at,
        expires_at=doc.expires_at,
    )
    if e is None:
        return s
    data: dict[str, Any] = r.corrected["invoice"] if r else (e.output or {})
    s.supplier_name = (data.get("supplier") or {}).get("name")
    s.invoice_number = data.get("invoice_number")
    raw_date = data.get("invoice_date")
    s.invoice_date = date.fromisoformat(raw_date) if raw_date else None
    raw_total = data.get("grand_total")
    s.grand_total = Decimal(str(raw_total)) if raw_total is not None else None
    s.backend = e.backend
    s.confidence = e.confidence
    s.cost_usd = e.cost_usd
    checks = (
        [Check.model_validate(c) for c in r.corrected.get("checks", [])]
        if r
        else _checks(e.validation)
    )
    s.error_count = sum(1 for c in checks if not c.ok and c.severity == Severity.error)
    return s


async def summaries_for(db: AsyncSession, docs: list[Document]) -> list[DocumentSummary]:
    ext = await latest_extractions(db, [d.id for d in docs])
    rev = await latest_reviews(db, [e.id for e in ext.values()])
    out = []
    for d in docs:
        e = ext.get(d.id)
        out.append(_summary(d, e, rev.get(e.id) if e else None))
    return out


async def detail_for(db: AsyncSession, doc: Document) -> DocumentDetail:
    ext = (await latest_extractions(db, [doc.id])).get(doc.id)
    rev = (await latest_reviews(db, [ext.id])).get(ext.id) if ext else None
    pages = await db.scalars(select(Page).where(Page.document_id == doc.id).order_by(Page.page_no))
    summary = _summary(doc, ext, rev)
    return DocumentDetail(
        **summary.model_dump(),
        page_list=[
            PageOut(page_no=p.page_no, kind=p.kind, width=p.width, height=p.height) for p in pages
        ],
        extraction=extraction_out(ext) if ext else None,
        review=review_out(rev, approved=bool(rev.corrected.get("approved"))) if rev else None,
    )
