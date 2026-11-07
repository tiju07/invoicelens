"""The extraction core: extract -> QR cross-check -> validate -> repair once -> score.

Pure (no database, no storage) so the worker and the offline eval harness run identical logic.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any

from PIL.Image import Image

from app.backends.base import BackendResult, ExtractionBackend, PageImage, RepairRequest
from app.pipeline.confidence import disagreements, leaf_paths, score
from app.pipeline.render import to_jpeg
from app.pipeline.validate import ValidationReport, validate
from app.schemas.draft import DraftInvoice, empty_draft, to_invoice
from app.schemas.gst_invoice import FieldMeta, FieldSource, GSTInvoice
from app.validators import einvoice_qr
from app.validators.checks import failed

OnEvent = Callable[[str, dict[str, Any]], Awaitable[None]]


async def _noop(event: str, data: dict[str, Any]) -> None:
    return None


@dataclass
class Evaluated:
    draft: DraftInvoice
    invoice: GSTInvoice | None
    report: ValidationReport
    uncertain: list[str]


@dataclass
class PipelineResult:
    first: Evaluated
    final: Evaluated
    repaired: bool
    field_meta: dict[str, FieldMeta]
    confidence: float
    calls: list[BackendResult] = field(default_factory=list)
    disagree: set[str] = field(default_factory=set)

    @property
    def cost_usd(self) -> Decimal | None:
        costs = [c.cost_usd for c in self.calls]
        return (
            None
            if any(c is None for c in costs)
            else sum((c or Decimal(0) for c in costs), Decimal(0))
        )

    @property
    def input_tokens(self) -> int:
        return sum(c.input_tokens for c in self.calls)

    @property
    def output_tokens(self) -> int:
        return sum(c.output_tokens for c in self.calls)

    @property
    def latency_ms(self) -> int:
        return sum(c.latency_ms for c in self.calls)

    @property
    def model(self) -> str:
        return self.calls[0].model if self.calls else "unknown"


def evaluate(
    result: BackendResult, qr: einvoice_qr.QrPayload | None, today: date | None
) -> Evaluated:
    if result.extraction is None:
        reason = "; ".join(result.notes) or "no output"
        checks = [
            failed("backend.empty", None, f"The model returned no usable extraction ({reason}).")
        ]
        return Evaluated(
            empty_draft(),
            None,
            ValidationReport(checks=checks, qr_found=qr is not None),
            ["invoice"],
        )
    draft = result.extraction.invoice
    invoice, missing = to_invoice(draft)
    if invoice is None:
        report = ValidationReport(checks=missing, qr_found=qr is not None)
    else:
        report = validate(invoice, qr, today)
    return Evaluated(draft, invoice, report, result.extraction.uncertain_fields)


def model_pages(images: list[Image], max_px: int) -> list[PageImage]:
    return [
        PageImage(to_jpeg(img, max_px), "image/jpeg", n) for n, img in enumerate(images, start=1)
    ]


async def run_pipeline(
    images: list[Image],
    backend: ExtractionBackend,
    *,
    max_px: int = 1568,
    repair_enabled: bool = True,
    agreement_backend: ExtractionBackend | None = None,
    today: date | None = None,
    on_event: OnEvent = _noop,
) -> PipelineResult:
    pages = model_pages(images, max_px)
    await on_event("stage", {"stage": "extracting", "backend": backend.name, "pages": len(pages)})
    first_call = await backend.extract(pages)
    calls = [first_call]
    qr = einvoice_qr.find_in_images(images)
    first = evaluate(first_call, qr, today)
    await on_event("extracted", {"latency_ms": first_call.latency_ms, "qr_found": qr is not None})
    await on_event(
        "validated", {"errors": len(first.report.errors), "checks": len(first.report.checks)}
    )

    final, repaired = first, False
    if repair_enabled and first.report.errors and first_call.extraction is not None:
        await on_event("stage", {"stage": "repairing", "failed_checks": len(first.report.errors)})
        second_call = await backend.extract(pages, RepairRequest(first.draft, first.report.errors))
        calls.append(second_call)
        second = evaluate(second_call, qr, today)
        # Keep the repair only if it actually reduced the number of failed checks.
        if second_call.extraction is not None and len(second.report.errors) < len(
            first.report.errors
        ):
            final, repaired = second, True
        await on_event("repaired", {"kept": repaired, "errors": len(final.report.errors)})

    disagree: set[str] = set()
    if agreement_backend is not None:
        await on_event("stage", {"stage": "cross-checking", "backend": agreement_backend.name})
        other_call = await agreement_backend.extract(pages)
        calls.append(other_call)
        if other_call.extraction is not None:
            disagree = disagreements(final.draft, other_call.extraction.invoice)

    meta, confidence = score(final.draft, final.report.checks, final.uncertain, disagree)
    if repaired:
        before = leaf_paths(first.draft.model_dump(mode="json"))
        for path, value in leaf_paths(final.draft.model_dump(mode="json")).items():
            if before.get(path) != value and path in meta:
                meta[path] = meta[path].model_copy(update={"source": FieldSource.repair})
    return PipelineResult(first, final, repaired, meta, confidence, calls, disagree)
