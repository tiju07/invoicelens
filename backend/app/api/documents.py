import hashlib
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.sse import EventSourceResponse, ServerSentEvent
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import events, limits, storage
from app.api.common import (
    audit,
    detail_for,
    enqueue,
    extraction_out,
    owned_document,
    summaries_for,
)
from app.config import BACKENDS, get_settings
from app.deps import DB, CurrentUser, Owner, RedisDep
from app.models import Document, DocumentSource, DocumentStatus, Extraction, Page, Role, User
from app.pipeline.render import UnsupportedFileError, count_pages, sniff
from app.schemas.api import DocumentDetail, DocumentList, ExtractIn, ExtractionOut, UploadResult

router = APIRouter(prefix="/documents", tags=["documents"])


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def create_document(
    db: AsyncSession,
    user: User,
    data: bytes,
    filename: str,
    source: DocumentSource,
) -> tuple[Document, bool]:
    """Store an upload and create its row; returns (document, is_duplicate)."""
    settings = get_settings()
    sha = hashlib.sha256(data).hexdigest()
    existing = await db.scalar(
        select(Document).where(Document.owner_id == user.id, Document.sha256 == sha)
    )
    if existing:
        return existing, True
    content_type = sniff(data)
    pages = count_pages(data)
    limit = settings.max_pages_demo if user.is_demo else settings.max_pages
    if pages > limit:
        raise UnsupportedFileError(f"This file has {pages} pages; the limit is {limit}.")
    doc_id = uuid.uuid7()
    key = f"docs/{doc_id}/original"
    await storage.put(key, data, content_type)
    doc = Document(
        id=doc_id,
        owner_id=user.id,
        source=source,
        filename=filename[:255] or "upload",
        sha256=sha,
        s3_key=key,
        pages=pages,
        status=DocumentStatus.queued,
        # Demo uploads disappear with the demo session; nothing from a demo is kept.
        expires_at=datetime.now(UTC) + timedelta(minutes=settings.demo_upload_ttl_min)
        if user.is_demo
        else None,
    )
    db.add(doc)
    await db.commit()
    return doc, False


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload(
    request: Request,
    response: Response,
    db: DB,
    redis: RedisDep,
    user: CurrentUser,
    file: Annotated[UploadFile, File(description="PDF, JPEG or PNG, up to 10 MB")],
    backend: Annotated[str | None, Query(description="Owner only: extraction backend")] = None,
) -> UploadResult:
    settings = get_settings()
    if user.role == Role.viewer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewers can't upload documents")
    if backend and user.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can choose a backend")
    if backend and backend not in BACKENDS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown backend {backend}")
    if user.is_demo and not await limits.hit(
        redis, f"rl:upload:{_client_ip(request)}", settings.rate_limit_uploads_per_hour, 3600
    ):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Demo uploads are limited to {settings.rate_limit_uploads_per_hour} per hour.",
        )
    max_bytes = settings.max_upload_mb * 1024 * 1024
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, f"Files must be {settings.max_upload_mb} MB or less."
        )
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The file is empty.")
    try:
        doc, duplicate = await create_document(
            db, user, data, file.filename or "upload", DocumentSource.upload
        )
    except UnsupportedFileError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    if duplicate:
        response.status_code = status.HTTP_200_OK
    else:
        await enqueue(request, doc.id, backend or settings.default_backend)
        await audit(db, user, "document.upload", {"document_id": str(doc.id)})
    [summary] = await summaries_for(db, [doc])
    return UploadResult(document=summary, duplicate=duplicate)


@router.get("")
async def list_documents(
    db: DB,
    user: CurrentUser,
    status_filter: Annotated[DocumentStatus | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query(max_length=100, description="Filename search")] = None,
    cursor: Annotated[uuid.UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> DocumentList:
    stmt = select(Document).where(Document.owner_id == user.id)
    if status_filter:
        stmt = stmt.where(Document.status == status_filter)
    if q:
        stmt = stmt.where(Document.filename.ilike(f"%{q}%"))
    if cursor:
        stmt = stmt.where(Document.id < cursor)  # uuid7 ids sort by creation time
    docs = list(await db.scalars(stmt.order_by(desc(Document.id)).limit(limit + 1)))
    more = len(docs) > limit
    docs = docs[:limit]
    return DocumentList(
        items=await summaries_for(db, docs),
        next_cursor=str(docs[-1].id) if more and docs else None,
    )


@router.get("/{document_id}")
async def get_document(document_id: uuid.UUID, db: DB, user: CurrentUser) -> DocumentDetail:
    return await detail_for(db, await owned_document(db, user, document_id))


@router.get("/{document_id}/extractions")
async def list_extractions(
    document_id: uuid.UUID, db: DB, user: CurrentUser
) -> list[ExtractionOut]:
    """Every extraction of this document, newest first (for comparing backends)."""
    doc = await owned_document(db, user, document_id)
    rows = await db.scalars(
        select(Extraction)
        .where(Extraction.document_id == doc.id)
        .order_by(desc(Extraction.created_at))
    )
    return [extraction_out(e) for e in rows]


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    if user.role == Role.viewer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewers can't delete documents")
    doc = await owned_document(db, user, document_id)
    await storage.delete_prefix(f"docs/{doc.id}/")
    await db.delete(doc)
    await audit(db, user, "document.delete", {"document_id": str(document_id)})


@router.get(
    "/{document_id}/pages/{page_no}/image",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
)
async def page_image(document_id: uuid.UUID, page_no: int, db: DB, user: CurrentUser) -> Response:
    # ponytail: streamed through the API with the session cookie instead of presigned S3 URLs,
    # which would point at the internal storage host. Same-origin, owner-checked, short cache.
    doc = await owned_document(db, user, document_id)
    page = await db.scalar(select(Page).where(Page.document_id == doc.id, Page.page_no == page_no))
    if page is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Page not found")
    data = await storage.get(page.s3_key)
    return Response(
        data,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/{document_id}/extract", status_code=status.HTTP_202_ACCEPTED)
async def re_extract(
    document_id: uuid.UUID, body: ExtractIn, request: Request, db: DB, user: Owner
) -> DocumentDetail:
    if body.backend not in BACKENDS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown backend {body.backend}"
        )
    doc = await owned_document(db, user, document_id)
    doc.status = DocumentStatus.queued
    await db.commit()
    await enqueue(request, doc.id, body.backend, rerun=True)
    await audit(db, user, "document.extract", {"document_id": str(doc.id), "backend": body.backend})
    return await detail_for(db, doc)


@router.get("/{document_id}/events", response_class=EventSourceResponse)
async def document_events(
    document_id: uuid.UUID, db: DB, redis: RedisDep, user: CurrentUser
) -> AsyncIterator[ServerSentEvent]:
    doc = await owned_document(db, user, document_id)
    if doc.status == DocumentStatus.failed:
        yield ServerSentEvent(event="error", data={"message": "Processing failed."})
        return
    if doc.status in {DocumentStatus.approved, DocumentStatus.needs_review}:
        # Already finished and possibly past the replay window: report the outcome directly.
        yield ServerSentEvent(event="routed", data={"status": doc.status})
        return
    event: dict[str, Any]
    async for event in events.stream(redis, doc.id):
        yield ServerSentEvent(event=event["event"], data=event["data"])
