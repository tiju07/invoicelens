import io
import json
from decimal import Decimal
from pathlib import Path

import pytest
from PIL import Image

from app.backends.base import BackendResult, PageImage, RepairRequest
from app.backends.fake import SAMPLES_DIR, FakeBackend
from app.pipeline.classify_page import classify
from app.pipeline.extract import run_pipeline
from app.pipeline.render import UnsupportedFileError, deskew, render, skew_angle, sniff
from app.schemas.draft import Extraction, from_invoice
from app.schemas.gst_invoice import FieldSource
from tests.factories import invoice

SAMPLES = {s["id"]: s for s in json.loads((SAMPLES_DIR / "samples.json").read_text())}


def sample_pages(sample_id: str) -> list[Image.Image]:
    data = (SAMPLES_DIR / SAMPLES[sample_id]["file"]).read_bytes()
    return [p.image for p in render(data)]


def misread_sample(field: str) -> str:
    return str(next(s for s, v in SAMPLES.items() if field in v["first_pass_misreads"]))


async def test_validators_catch_misread_and_repair_fixes_it() -> None:
    sid = misread_sample("supplier.gstin")
    events: list[str] = []

    async def on_event(event: str, data: dict[str, object]) -> None:
        events.append(event)

    result = await run_pipeline(sample_pages(sid), FakeBackend(), on_event=on_event)
    assert any(c.code == "gstin.checksum" for c in result.first.report.errors)
    assert result.repaired
    assert result.final.report.ok
    assert result.field_meta["supplier.gstin"].source == FieldSource.repair
    assert result.confidence >= 0.9
    assert events == ["stage", "extracted", "validated", "stage", "repaired"]


async def test_clean_sample_is_auto_approvable_and_qr_confirms_fields() -> None:
    sid = next(
        s for s, v in SAMPLES.items() if not v["first_pass_misreads"] and "QR" in v["description"]
    )
    result = await run_pipeline(sample_pages(sid), FakeBackend())
    assert result.final.report.ok
    assert result.final.report.qr_found
    assert not result.repaired
    assert result.field_meta["supplier.gstin"].confidence == 0.99
    assert result.confidence >= 0.9


async def test_unknown_document_goes_to_review() -> None:
    blank = Image.new("RGB", (1240, 1754), "white")
    result = await run_pipeline([blank], FakeBackend())
    assert result.confidence == 0.0
    assert any(c.code == "schema.missing" for c in result.final.report.errors)


class ScriptedBackend:
    """Returns pre-set drafts, one per call, to exercise pipeline branches."""

    name = "scripted"

    def __init__(self, *outputs: Extraction | None) -> None:
        self.outputs = list(outputs)
        self.repairs: list[RepairRequest | None] = []

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult:
        self.repairs.append(repair)
        return BackendResult(
            extraction=self.outputs.pop(0),
            model="scripted",
            input_tokens=100,
            output_tokens=50,
            cost_usd=Decimal("0.001"),
        )


def _extraction(**overrides: object) -> Extraction:
    draft = from_invoice(invoice()).model_copy(update=overrides)
    return Extraction(invoice=draft, uncertain_fields=[])


async def test_repair_is_discarded_when_it_does_not_help() -> None:
    bad = _extraction(grand_total=Decimal(1))
    backend = ScriptedBackend(bad, bad)
    result = await run_pipeline([Image.new("RGB", (100, 100))], backend)
    assert not result.repaired
    assert result.cost_usd == Decimal("0.002")
    assert backend.repairs[1] is not None
    assert any(c.code == "arith.grand_total" for c in backend.repairs[1].failed_checks)


async def test_missing_required_field_is_reported() -> None:
    backend = ScriptedBackend(_extraction(invoice_number=None), _extraction(invoice_number=None))
    result = await run_pipeline([Image.new("RGB", (100, 100))], backend)
    assert {c.field for c in result.final.report.errors} == {"invoice_number"}


async def test_disagreeing_second_backend_lowers_confidence() -> None:
    good = _extraction()
    other = _extraction(invoice_number="INV/OTHER")
    result = await run_pipeline(
        [Image.new("RGB", (100, 100))],
        ScriptedBackend(good),
        agreement_backend=ScriptedBackend(other),
    )
    assert result.disagree == {"invoice_number"}
    assert result.confidence < 0.9


async def test_model_refusal_or_empty_output_is_handled() -> None:
    result = await run_pipeline([Image.new("RGB", (100, 100))], ScriptedBackend(None))
    assert [c.code for c in result.final.report.errors] == ["backend.empty"]
    assert result.confidence == 0.0


def test_sniff_rejects_unknown_types() -> None:
    assert sniff(b"%PDF-1.7 ...") == "application/pdf"
    with pytest.raises(UnsupportedFileError):
        sniff(b"<html>not an invoice</html>")


def test_exif_orientation_and_deskew() -> None:
    img = Image.new("RGB", (400, 200), "white")
    for y in range(20, 180, 20):
        img.paste((0, 0, 0), (40, y, 360, y + 4))
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90° clockwise on display
    img.save(buf, "JPEG", exif=exif)
    [page] = render(buf.getvalue())
    assert page.image.size[0] < page.image.size[1]  # portrait after EXIF transpose

    for degrees in (4, -3):
        tilted = img.rotate(degrees, expand=True, fillcolor="white")
        assert abs(skew_angle(tilted) - degrees) < 0.5
        assert abs(skew_angle(deskew(tilted))) < 0.5


def test_blank_continuation_pages_are_skipped() -> None:
    assert classify(1, Image.new("RGB", (100, 100), "white")) == "invoice"
    assert classify(2, Image.new("RGB", (100, 100), "white")) == "other"
    busy = Image.new("RGB", (100, 100), "white")
    busy.paste((0, 0, 0), (10, 10, 90, 40))
    assert classify(2, busy) == "continuation"


def test_samples_are_synthetic_and_present() -> None:
    assert len(SAMPLES) >= 10
    for s in SAMPLES.values():
        assert s["synthetic"] is True
        assert Path(SAMPLES_DIR / s["file"]).exists()


async def test_concurrent_pdf_renders_do_not_crash() -> None:
    import asyncio

    data = (
        SAMPLES_DIR / next(s["file"] for s in SAMPLES.values() if s["file"].endswith(".pdf"))
    ).read_bytes()
    results = await asyncio.gather(*(asyncio.to_thread(render, data, 150) for _ in range(6)))
    assert all(len(r) >= 1 for r in results)
