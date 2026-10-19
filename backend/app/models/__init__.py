import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any, ClassVar

from sqlalchemy import (
    ARRAY,
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    MetaData,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Role(StrEnum):
    owner = "owner"
    reviewer = "reviewer"
    viewer = "viewer"


class DocumentSource(StrEnum):
    upload = "upload"
    api = "api"
    demo_sample = "demo_sample"


class DocumentStatus(StrEnum):
    queued = "queued"
    processing = "processing"
    needs_review = "needs_review"
    approved = "approved"
    failed = "failed"


class PageKind(StrEnum):
    invoice = "invoice"
    continuation = "continuation"
    other = "other"


def _enum(cls: type[StrEnum]) -> Enum:
    # VARCHAR + CHECK instead of native PG enums: adding a value needs no ALTER TYPE migration.
    return Enum(
        cls,
        native_enum=False,
        create_constraint=True,
        length=16,
        values_callable=lambda e: [m.value for m in e],
    )


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(primary_key=True, default=uuid.uuid7)


def _created_at() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map: ClassVar = {dict[str, Any]: JSONB, datetime: DateTime(timezone=True)}


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = _pk()
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str | None] = mapped_column(Text)  # None for demo personas
    role: Mapped[Role] = mapped_column(_enum(Role))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = _created_at()


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("owner_id", "sha256"),)
    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    source: Mapped[DocumentSource] = mapped_column(_enum(DocumentSource))
    filename: Mapped[str] = mapped_column(String(255))
    sha256: Mapped[str] = mapped_column(String(64))
    s3_key: Mapped[str] = mapped_column(Text)
    pages: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[DocumentStatus] = mapped_column(
        _enum(DocumentStatus), default=DocumentStatus.queued, index=True
    )
    created_at: Mapped[datetime] = _created_at()
    expires_at: Mapped[datetime | None]


class Page(Base):
    __tablename__ = "pages"
    __table_args__ = (UniqueConstraint("document_id", "page_no"),)
    id: Mapped[uuid.UUID] = _pk()
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    page_no: Mapped[int]
    s3_key: Mapped[str] = mapped_column(Text)
    kind: Mapped[PageKind | None] = mapped_column(_enum(PageKind))
    width: Mapped[int]
    height: Mapped[int]


class Extraction(Base):
    __tablename__ = "extractions"
    id: Mapped[uuid.UUID] = _pk()
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    backend: Mapped[str] = mapped_column(String(32))
    model_version: Mapped[str] = mapped_column(String(128))
    output: Mapped[dict[str, Any] | None]
    field_meta: Mapped[dict[str, Any] | None]
    validation: Mapped[dict[str, Any] | None]
    repaired: Mapped[bool] = mapped_column(Boolean, default=False)
    confidence: Mapped[float | None] = mapped_column(Float)
    input_tokens: Mapped[int | None]
    output_tokens: Mapped[int | None]
    cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6))
    latency_ms: Mapped[int | None]
    trace_id: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime] = _created_at()


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[uuid.UUID] = _pk()
    extraction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("extractions.id", ondelete="CASCADE"), index=True
    )
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    corrected: Mapped[dict[str, Any]]
    fields_changed: Mapped[list[str]] = mapped_column(ARRAY(Text))
    duration_s: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = _created_at()


class DatasetVersion(Base):
    __tablename__ = "dataset_versions"
    id: Mapped[uuid.UUID] = _pk()
    name: Mapped[str] = mapped_column(String(128), unique=True)
    n_train: Mapped[int]
    n_val: Mapped[int]
    n_test: Mapped[int]
    manifest_sha: Mapped[str] = mapped_column(String(64))
    source_breakdown: Mapped[dict[str, Any]]
    created_at: Mapped[datetime] = _created_at()


class ModelVersion(Base):
    __tablename__ = "model_versions"
    id: Mapped[uuid.UUID] = _pk()
    base_model: Mapped[str] = mapped_column(String(255))
    adapter_uri: Mapped[str | None] = mapped_column(Text)
    quantization: Mapped[str | None] = mapped_column(String(32))
    dataset_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("dataset_versions.id", ondelete="SET NULL")
    )
    mlflow_run_id: Mapped[str | None] = mapped_column(String(64))
    eval: Mapped[dict[str, Any] | None]
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = _created_at()


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any]]
    created_at: Mapped[datetime] = _created_at()
