"""One interface for every extraction backend (frontier VLM, OCR + LLM, fine-tuned VLM, fake)."""

import base64
import time
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Protocol

from app.schemas.draft import DraftInvoice, Extraction
from app.validators.checks import Check


class BackendUnavailableError(RuntimeError):
    """The backend is not configured (missing key/endpoint) or is disabled right now."""


class BackendTransientError(RuntimeError):
    """A retryable failure (rate limit, timeout, 5xx); the worker retries with backoff."""


@dataclass(frozen=True)
class PageImage:
    data: bytes
    media_type: str  # image/jpeg or image/png
    page_no: int

    def b64(self) -> str:
        return base64.standard_b64encode(self.data).decode()


@dataclass(frozen=True)
class RepairRequest:
    previous: DraftInvoice
    failed_checks: list[Check]


@dataclass
class BackendResult:
    extraction: Extraction | None  # None when the model returned nothing usable
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: Decimal | None = Decimal(0)
    latency_ms: int = 0
    notes: list[str] = field(default_factory=list)


class ExtractionBackend(Protocol):
    name: str

    async def extract(
        self, pages: list[PageImage], repair: RepairRequest | None = None
    ) -> BackendResult: ...


class Stopwatch:
    def __enter__(self) -> Stopwatch:
        self.start = time.perf_counter()
        return self

    def __exit__(self, *_: object) -> None:
        self.ms = int((time.perf_counter() - self.start) * 1000)
