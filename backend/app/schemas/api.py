import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.models import DocumentSource, DocumentStatus, PageKind
from app.schemas.draft import DraftInvoice
from app.schemas.gst_invoice import FieldMeta, GSTInvoice
from app.validators.checks import Check


class ExtractionOut(BaseModel):
    id: uuid.UUID
    backend: str
    model_version: str
    output: DraftInvoice
    field_meta: dict[str, FieldMeta]
    checks: list[Check]
    qr_found: bool
    first_pass_errors: int
    uncertain_fields: list[str]
    disagreements: list[str]
    notes: list[str]
    repaired: bool
    confidence: float | None
    input_tokens: int | None
    output_tokens: int | None
    cost_usd: Decimal | None
    latency_ms: int | None
    created_at: datetime


class ReviewOut(BaseModel):
    id: uuid.UUID
    extraction_id: uuid.UUID
    corrected: GSTInvoice
    fields_changed: list[str]
    checks: list[Check]
    approved: bool
    created_at: datetime


class PageOut(BaseModel):
    page_no: int
    kind: PageKind | None
    width: int
    height: int


class DocumentSummary(BaseModel):
    id: uuid.UUID
    filename: str
    source: DocumentSource
    status: DocumentStatus
    pages: int
    created_at: datetime
    expires_at: datetime | None
    supplier_name: str | None = None
    invoice_number: str | None = None
    invoice_date: date | None = None
    grand_total: Decimal | None = None
    backend: str | None = None
    confidence: float | None = None
    cost_usd: Decimal | None = None
    error_count: int | None = None


class DocumentDetail(DocumentSummary):
    page_list: list[PageOut]
    extraction: ExtractionOut | None
    review: ReviewOut | None


class DocumentList(BaseModel):
    items: list[DocumentSummary]
    next_cursor: str | None


class UploadResult(BaseModel):
    document: DocumentSummary
    duplicate: bool


class ExtractIn(BaseModel):
    backend: str


class ReviewIn(BaseModel):
    extraction_id: uuid.UUID
    corrected: GSTInvoice
    duration_s: float | None = None
    approve: bool = False


class QueueCounts(BaseModel):
    queued: int
    processing: int
    needs_review: int
    approved: int
    failed: int


class Queue(BaseModel):
    counts: QueueCounts
    items: list[DocumentSummary]


class Sample(BaseModel):
    id: str
    title: str
    description: str
    template: str
    pages: int


class DatasetOut(BaseModel):
    id: uuid.UUID
    name: str
    n_train: int
    n_val: int
    n_test: int
    manifest_sha: str
    source_breakdown: dict[str, int]
    created_at: datetime


class ModelOut(BaseModel):
    id: uuid.UUID
    base_model: str
    adapter_uri: str | None
    quantization: str | None
    dataset_version_id: uuid.UUID | None
    mlflow_run_id: str | None
    eval: dict[str, object] | None
    is_active: bool
    created_at: datetime


class BackendInfo(BaseModel):
    name: str
    available: bool
    reason: str | None


class Limits(BaseModel):
    max_upload_mb: int
    max_pages: int
    budget_exhausted: bool
    default_backend: str
    backends: list[BackendInfo]


ExportFormat = Literal["json", "csv"]
