"""Owner-only flywheel endpoints: training-data exports and model versions."""

import hashlib
import json
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select, update

from app import storage
from app.api.common import audit, latest_extractions, latest_reviews
from app.deps import DB, Owner
from app.models import DatasetVersion, Document, DocumentStatus, ModelVersion, Page, User
from app.schemas.api import DatasetOut, ModelOut

router = APIRouter(tags=["flywheel"])


def _dataset_out(d: DatasetVersion) -> DatasetOut:
    return DatasetOut(
        id=d.id,
        name=d.name,
        n_train=d.n_train,
        n_val=d.n_val,
        n_test=d.n_test,
        manifest_sha=d.manifest_sha,
        source_breakdown=d.source_breakdown,
        created_at=d.created_at,
    )


@router.get("/datasets")
async def list_datasets(db: DB, user: Owner) -> list[DatasetOut]:
    rows = await db.scalars(select(DatasetVersion).order_by(DatasetVersion.created_at.desc()))
    return [_dataset_out(d) for d in rows]


@router.post("/datasets/export", status_code=status.HTTP_201_CREATED)
async def export_dataset(db: DB, user: Owner) -> DatasetOut:
    """Snapshot human-approved corrections as gold labels for the next fine-tune.

    Only reviewed documents from non-demo accounts are included: demo uploads are never used for
    training. Synthetic data is added at training time by training/build_dataset.py.
    """
    docs = list(
        await db.scalars(
            select(Document)
            .join(User, User.id == Document.owner_id)
            .where(User.is_demo.is_(False), Document.status == DocumentStatus.approved)
        )
    )
    ext = await latest_extractions(db, [d.id for d in docs])
    rev = await latest_reviews(db, [e.id for e in ext.values()])
    lines = []
    for d in docs:
        e = ext.get(d.id)
        r = rev.get(e.id) if e else None
        if r is None or not r.corrected.get("approved"):
            continue
        pages = await db.scalars(
            select(Page.s3_key).where(Page.document_id == d.id).order_by(Page.page_no)
        )
        lines.append(
            json.dumps(
                {
                    "id": str(d.id),
                    "source": "human_reviewed",
                    "sha256": d.sha256,
                    "pages": list(pages),
                    "label": r.corrected["invoice"],
                    "fields_changed": r.fields_changed,
                },
                sort_keys=True,
            )
        )
    if not lines:
        raise HTTPException(status.HTTP_409_CONFLICT, "No approved, human-reviewed documents yet")
    body = ("\n".join(lines) + "\n").encode()
    sha = hashlib.sha256(body).hexdigest()
    name = f"flywheel-{datetime.now(UTC):%Y%m%d-%H%M%S}"
    await storage.put(f"exports/datasets/{name}/manifest.jsonl", body, "application/x-ndjson")
    dataset = DatasetVersion(
        name=name,
        n_train=len(lines),
        n_val=0,
        n_test=0,
        manifest_sha=sha,
        source_breakdown={"human_reviewed": len(lines)},
    )
    db.add(dataset)
    await db.commit()
    await audit(db, user, "dataset.export", {"name": name, "n": len(lines)})
    return _dataset_out(dataset)


def _model_out(m: ModelVersion) -> ModelOut:
    return ModelOut(
        id=m.id,
        base_model=m.base_model,
        adapter_uri=m.adapter_uri,
        quantization=m.quantization,
        dataset_version_id=m.dataset_version_id,
        mlflow_run_id=m.mlflow_run_id,
        eval=m.eval,
        is_active=m.is_active,
        created_at=m.created_at,
    )


@router.get("/models")
async def list_models(db: DB, user: Owner) -> list[ModelOut]:
    rows = await db.scalars(select(ModelVersion).order_by(ModelVersion.created_at.desc()))
    return [_model_out(m) for m in rows]


@router.post("/models/{model_id}/activate")
async def activate_model(model_id: uuid.UUID, db: DB, user: Owner) -> ModelOut:
    model = await db.get(ModelVersion, model_id)
    if model is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Model not found")
    await db.execute(update(ModelVersion).values(is_active=False))
    model.is_active = True
    await db.commit()
    await audit(db, user, "model.activate", {"model_id": str(model_id)})
    return _model_out(model)
