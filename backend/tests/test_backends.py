"""Backends without network: request shape, cost accounting and OCR layout, using stubs."""

import json
from collections.abc import Iterator
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from app.backends import get_backend
from app.backends.anthropic_vlm import FALLBACK_BETA, AnthropicVLM
from app.backends.base import BackendUnavailableError, PageImage, RepairRequest
from app.backends.fake import SAMPLES_DIR
from app.backends.ocr_llm import OcrLLM, layout_text, ocr_page
from app.config import get_settings
from app.pipeline.render import render, to_jpeg
from app.schemas.draft import Extraction, from_invoice
from app.validators.checks import failed
from tests.factories import invoice


class StubMessages:
    def __init__(self, stop_reason: str = "end_turn", model: str = "claude-sonnet-5-5") -> None:
        self.calls: list[dict[str, Any]] = []
        self.stop_reason = stop_reason
        self.model = model

    async def parse(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        return SimpleNamespace(
            parsed_output=Extraction(invoice=from_invoice(invoice()), uncertain_fields=[]),
            stop_reason=self.stop_reason,
            stop_details=SimpleNamespace(category="cyber")
            if self.stop_reason == "refusal"
            else None,
            model=self.model,
            usage=SimpleNamespace(
                input_tokens=1000,
                output_tokens=500,
                cache_creation_input_tokens=0,
                cache_read_input_tokens=2000,
            ),
        )


@pytest.fixture
def keyed(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _stub(backend: AnthropicVLM, stub: StubMessages) -> None:
    backend.client = SimpleNamespace(beta=SimpleNamespace(messages=stub))  # type: ignore[assignment]


PAGE = PageImage(b"\xff\xd8\xff fake jpeg", "image/jpeg", 1)


async def test_claude_request_shape_and_cost(keyed: None) -> None:
    backend = AnthropicVLM()
    stub = StubMessages()
    _stub(backend, stub)
    result = await backend.extract([PAGE])
    call = stub.calls[0]
    assert call["model"] == "claude-sonnet-5-5"
    assert call["system"][0]["cache_control"] == {"type": "ephemeral"}
    assert call["betas"] == [FALLBACK_BETA]
    assert call["fallbacks"] == "default"
    assert call["output_format"] is Extraction
    assert call["messages"][0]["content"][0]["type"] == "image"
    assert result.extraction is not None
    # 1000 in x $2 + 500 out x $10 + 2000 cache reads x $0.10, per million tokens
    assert result.cost_usd == Decimal("0.0072")
    assert result.input_tokens == 3000


async def test_repair_appends_previous_answer_and_failed_checks(keyed: None) -> None:
    backend = AnthropicVLM()
    stub = StubMessages()
    _stub(backend, stub)
    draft = from_invoice(invoice())
    check = failed("arith.grand_total", "grand_total", "Grand total does not add up.")
    await backend.extract([PAGE], RepairRequest(draft, [check]))
    roles = [m["role"] for m in stub.calls[0]["messages"]]
    assert roles == ["user", "assistant", "user"]
    assert (
        json.loads(stub.calls[0]["messages"][1]["content"])["invoice_number"]
        == draft.invoice_number
    )
    assert "Grand total does not add up." in stub.calls[0]["messages"][2]["content"]


async def test_refusal_and_fallback_are_reported(keyed: None) -> None:
    backend = AnthropicVLM()
    _stub(backend, StubMessages(stop_reason="refusal", model="claude-opus-5-5"))
    result = await backend.extract([PAGE])
    assert result.extraction is None
    assert any("refused" in n for n in result.notes)
    assert any("fallback" in n for n in result.notes)
    assert result.cost_usd is None  # no official price on file for the fallback model here


async def test_ocr_backend_sends_text_to_the_fast_model(
    keyed: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.backends.ocr_llm.ocr_page", lambda data: "GSTIN 29AAICD5570D1ZK")
    backend = OcrLLM()
    stub = StubMessages(model="claude-haiku-5-5")
    _stub(backend, stub)
    result = await backend.extract([PAGE])
    call = stub.calls[0]
    assert call["model"] == "claude-haiku-5-5"
    assert "fallbacks" not in call
    assert call["messages"][0]["content"][0] == {
        "type": "text",
        "text": "--- Page 1 ---\nGSTIN 29AAICD5570D1ZK",
    }
    assert "OCR" in call["system"][0]["text"]
    assert result.cost_usd == Decimal("0.00037")


def test_backends_need_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    get_settings.cache_clear()
    for name in ("anthropic_vlm", "ocr_llm", "azure_openai_vlm", "vllm_vlm", "nope"):
        with pytest.raises(BackendUnavailableError):
            get_backend(name)
    get_settings.cache_clear()


def test_layout_groups_words_into_lines_and_cells() -> None:
    def box(x0: float, y0: float, x1: float, y1: float) -> list[list[float]]:
        return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

    boxes = np.array(
        [box(300, 52, 360, 70), box(10, 50, 80, 70), box(90, 51, 150, 69), box(10, 100, 80, 120)]
    )
    text = layout_text(boxes, ("1,234.00", "Steel", "almirah", "Total"))
    assert text.splitlines() == ["Steel almirah | 1,234.00", "Total"]
    assert layout_text(None, ()) == ""


def test_ocr_reads_a_sample_invoice() -> None:
    sample = json.loads((SAMPLES_DIR / "samples.json").read_text())[1]
    page = render((SAMPLES_DIR / sample["file"]).read_bytes())[0].image
    text = ocr_page(to_jpeg(page, 1568))
    assert sample["label"]["invoice_number"] in text.replace(" ", "")


async def test_azure_request_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.backends.azure_openai_vlm import AzureOpenAIVLM

    for k, v in {
        "AZURE_OPENAI_ENDPOINT": "https://example.openai.azure.com",
        "AZURE_OPENAI_API_KEY": "k",
        "AZURE_OPENAI_DEPLOYMENT": "invoices",
        "AZURE_OPENAI_API_VERSION": "2025-01-01",
    }.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    backend = AzureOpenAIVLM()
    calls: list[dict[str, Any]] = []

    async def parse(**kwargs: Any) -> SimpleNamespace:
        calls.append(kwargs)
        message = SimpleNamespace(
            parsed=Extraction(invoice=from_invoice(invoice()), uncertain_fields=[]), refusal=None
        )
        usage = SimpleNamespace(prompt_tokens=1200, completion_tokens=400)
        return SimpleNamespace(
            choices=[SimpleNamespace(message=message)], usage=usage, model="gpt-4o-mini"
        )

    backend.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(parse=parse)))  # type: ignore[assignment]
    draft = from_invoice(invoice())
    result = await backend.extract([PAGE], RepairRequest(draft, [failed("x", None, "fix it")]))
    get_settings.cache_clear()
    assert calls[0]["model"] == "invoices"
    assert calls[0]["response_format"] is Extraction
    assert [m["role"] for m in calls[0]["messages"]] == ["system", "user", "assistant", "user"]
    assert calls[0]["messages"][1]["content"][0]["image_url"]["url"].startswith(
        "data:image/jpeg;base64,"
    )
    assert result.extraction is not None
    assert result.cost_usd is None  # Azure prices depend on the deployment; never guessed


async def test_vllm_backend_uses_guided_json_and_latency_cost(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.backends.vllm_vlm import VllmVLM

    monkeypatch.setenv("VLLM_BASE_URL", "https://example--invoicelens-vllm-serve.modal.run/")
    monkeypatch.setenv("VLLM_MODEL", "invoicelens")
    monkeypatch.setenv("VLLM_API_KEY", "secret")
    get_settings.cache_clear()
    backend = VllmVLM()
    get_settings.cache_clear()
    assert (
        str(backend.client.base_url).rstrip("/")
        == "https://example--invoicelens-vllm-serve.modal.run/v1"
    )
    seen: dict[str, Any] = {}

    async def parse(**kwargs: Any) -> SimpleNamespace:
        seen.update(kwargs)
        message = SimpleNamespace(
            parsed=Extraction(invoice=from_invoice(invoice()), uncertain_fields=[]), refusal=None
        )
        return SimpleNamespace(
            choices=[SimpleNamespace(message=message)], usage=None, model="invoicelens"
        )

    backend.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(parse=parse)))  # type: ignore[assignment]
    result = await backend.extract([PAGE])
    assert seen["response_format"] is Extraction  # vLLM turns the schema into guided decoding
    assert result.cost_usd is not None
    assert result.cost_usd < Decimal("0.01")
