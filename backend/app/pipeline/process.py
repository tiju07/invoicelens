"""Worker job: load an uploaded document, run the pipeline, persist results, emit SSE events."""

import asyncio
import uuid
from typing import Any

import structlog
from arq import Retry
from opentelemetry import trace
from redis.asyncio import Redis
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app import events, limits, storage
from app.backends import get_backend
from app.backends.base import BackendTransientError, BackendUnavailableError
from app.config import get_settings
from app.models import Document, DocumentStatus, Extraction, Page, PageKind, User
from app.pipeline.classify_page import classify
from app.pipeline.extract import run_pipeline
from app.pipeline.render import UnsupportedFileError, render, to_jpeg
from app.pipeline.route import route

log = structlog.get_logger()
tracer = trace.get_tracer("invoicelens.pipeline")
PAID_BACKENDS = {"anthropic_vlm", "azure_openai_vlm", "ocr_llm", "vllm_vlm"}
MAX_TRIES = 4


def page_key(document_id: uuid.UUID, page_no: int) -> str:
    return f"docs/{document_id}/pages/{page_no}.jpg"


async def _fail(db: AsyncSession, redis: Redis, doc: Document, message: str) -> None:
    doc.status = DocumentStatus.failed
    await db.commit()
    await events.publish(redis, doc.id, "error", message=message)


async def process_document(ctx: dict[str, Any], document_id: str, backend_name: str) -> None:
    settings = get_settings()
    sessionmaker: async_sessionmaker[AsyncSession] = ctx["sessionmaker"]
    redis: Redis = ctx["redis_app"]
    doc_id = uuid.UUID(document_id)
    async with sessionmaker() as db:
        doc = await db.get(Document, doc_id)
        if doc is None:
            return  # deleted (e.g. demo expiry) before the job ran
        owner = await db.get(User, doc.owner_id)
        if ctx.get("job_try", 1) == 1:
            await events.reset(redis, doc_id)
        doc.status = DocumentStatus.processing
        await db.commit()

        async def on_event(event: str, data: dict[str, Any]) -> None:
            await events.publish(redis, doc_id, event, **data)

        with tracer.start_as_current_span("process_document") as span:
            span.set_attribute("document.id", document_id)
            span.set_attribute("gen_ai.system", backend_name)
            try:
                over_budget = (
                    owner is not None
                    and owner.is_demo
                    and backend_name in PAID_BACKENDS
                    and await limits.spent_today(redis) >= settings.daily_budget_usd
                )
                if over_budget:
                    await _fail(db, redis, doc, "The demo's daily model budget is used up.")
                    return
                backend = get_backend(backend_name)
                agreement = (
                    get_backend(settings.agreement_backend) if settings.agreement_backend else None
                )
                await on_event("stage", {"stage": "rendering"})
                original = await storage.get(doc.s3_key)
                # Rendering and JPEG encoding are CPU-bound; keep them off the event loop.
                rendered = await asyncio.to_thread(
                    render, original, settings.render_dpi, settings.max_pages
                )
                kinds = {p.page_no: classify(p.page_no, p.image) for p in rendered}
                await db.execute(delete(Page).where(Page.document_id == doc.id))
                for p in rendered:
                    jpeg = await asyncio.to_thread(to_jpeg, p.image, None, 90)
                    await storage.put(page_key(doc.id, p.page_no), jpeg, "image/jpeg")
                    db.add(
                        Page(
                            document_id=doc.id,
                            page_no=p.page_no,
                            s3_key=page_key(doc.id, p.page_no),
                            kind=kinds[p.page_no],
                            width=p.image.width,
                            height=p.image.height,
                        )
                    )
                doc.pages = len(rendered)
                await db.commit()
                images = [p.image for p in rendered if kinds[p.page_no] != PageKind.other]
                result = await run_pipeline(
                    images,
                    backend,
                    max_px=settings.model_image_max_px,
                    repair_enabled=settings.repair_enabled,
                    agreement_backend=agreement,
                    on_event=on_event,
                )
            except BackendTransientError as e:
                if ctx.get("job_try", 1) < MAX_TRIES:
                    log.warning("backend_retry", document_id=document_id, error=str(e))
                    raise Retry(defer=2 ** ctx.get("job_try", 1) * 5) from e
                await _fail(db, redis, doc, "The extraction model is unavailable. Try again later.")
                return
            except BackendUnavailableError as e:
                await _fail(db, redis, doc, str(e))
                return
            except UnsupportedFileError as e:
                await _fail(db, redis, doc, str(e))
                return

            if result.cost_usd:
                await limits.add_spend(redis, result.cost_usd)
            final = result.final
            db.add(
                Extraction(
                    document_id=doc.id,
                    backend=backend_name,
                    model_version=result.model,
                    output=final.draft.model_dump(mode="json"),
                    field_meta={k: v.model_dump(mode="json") for k, v in result.field_meta.items()},
                    validation={
                        "checks": [c.model_dump(mode="json") for c in final.report.checks],
                        "qr_found": final.report.qr_found,
                        "first_pass_errors": len(result.first.report.errors),
                        "uncertain_fields": final.uncertain,
                        "disagreements": sorted(result.disagree),
                        "notes": [n for c in result.calls for n in c.notes],
                    },
                    repaired=result.repaired,
                    confidence=result.confidence,
                    input_tokens=result.input_tokens,
                    output_tokens=result.output_tokens,
                    cost_usd=result.cost_usd,
                    latency_ms=result.latency_ms,
                    trace_id=format(span.get_span_context().trace_id, "032x"),
                )
            )
            doc.status = route(result.confidence, settings.auto_approve_min_confidence)
            await db.commit()
            span.set_attribute("gen_ai.usage.input_tokens", result.input_tokens)
            span.set_attribute("gen_ai.usage.output_tokens", result.output_tokens)
            await on_event(
                "routed",
                {
                    "status": doc.status,
                    "confidence": result.confidence,
                    "errors": len(final.report.errors),
                    "repaired": result.repaired,
                },
            )
