from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app.api.common import audit, owned_document, review_out, summaries_for
from app.deps import DB, CurrentUser, Reviewer
from app.models import Document, DocumentStatus, Extraction, Review
from app.pipeline.confidence import leaf_paths
from app.pipeline.validate import validate
from app.schemas.api import Queue, QueueCounts, ReviewIn, ReviewOut

router = APIRouter(tags=["review"])


@router.get("/review/queue")
async def review_queue(
    db: DB, user: CurrentUser, limit: Annotated[int, Query(ge=1, le=200)] = 100
) -> Queue:
    counts = dict.fromkeys([s.value for s in DocumentStatus], 0)
    rows = await db.execute(
        select(Document.status, func.count())
        .where(Document.owner_id == user.id)
        .group_by(Document.status)
    )
    for s, n in rows.tuples():
        counts[s] = n
    docs = list(
        await db.scalars(
            select(Document)
            .where(Document.owner_id == user.id, Document.status == DocumentStatus.needs_review)
            .order_by(Document.created_at)
            .limit(limit)
        )
    )
    items = await summaries_for(db, docs)
    # Least confident first: those are the ones most likely to hold a real error.
    items.sort(key=lambda s: s.confidence if s.confidence is not None else -1.0)
    return Queue(counts=QueueCounts(**counts), items=items)


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
async def submit_review(body: ReviewIn, db: DB, user: Reviewer) -> ReviewOut:
    extraction = await db.get(Extraction, body.extraction_id)
    if extraction is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Extraction not found")
    doc = await owned_document(db, user, extraction.document_id)
    report = validate(body.corrected)
    before = leaf_paths(extraction.output or {})
    after = leaf_paths(body.corrected.model_dump(mode="json"))
    changed = sorted(
        p for p in after.keys() | before.keys() if str(before.get(p)) != str(after.get(p))
    )
    review = Review(
        extraction_id=extraction.id,
        reviewer_id=user.id,
        corrected={
            "invoice": body.corrected.model_dump(mode="json"),
            "checks": [c.model_dump(mode="json") for c in report.checks],
            "approved": body.approve,
        },
        fields_changed=changed,
        duration_s=body.duration_s,
    )
    db.add(review)
    # Approving with open validation errors is allowed: the printed invoice itself may be wrong.
    # The remaining errors stay attached to the review for the audit trail.
    doc.status = DocumentStatus.approved if body.approve else DocumentStatus.needs_review
    await db.commit()
    await audit(
        db,
        user,
        "review.submit",
        {"document_id": str(doc.id), "approved": body.approve, "changed": len(changed)},
    )
    await db.refresh(review)
    return review_out(review, approved=body.approve)
