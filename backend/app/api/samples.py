import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.api.common import enqueue, summaries_for
from app.api.documents import create_document
from app.config import get_settings
from app.deps import DB, CurrentUser
from app.models import DocumentSource, Role
from app.schemas.api import Sample, UploadResult

router = APIRouter(prefix="/samples", tags=["samples"])
SAMPLES_DIR = Path(__file__).parent.parent / "samples"


@lru_cache
def _registry() -> dict[str, dict[str, Any]]:
    path = SAMPLES_DIR / "samples.json"
    if not path.exists():
        return {}
    return {s["id"]: s for s in json.loads(path.read_text())}


@router.get("")
async def list_samples() -> list[Sample]:
    return [
        Sample(
            id=s["id"],
            title=s["title"],
            description=s["description"],
            template=s["template"],
            pages=s["pages"],
        )
        for s in _registry().values()
    ]


@router.get(
    "/{sample_id}/thumbnail",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
)
async def sample_thumbnail(sample_id: str) -> Response:
    sample = _registry().get(sample_id)
    if sample is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sample not found")
    return Response(
        (SAMPLES_DIR / sample["thumbnail"]).read_bytes(),
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.post("/{sample_id}/use", status_code=status.HTTP_201_CREATED)
async def use_sample(sample_id: str, request: Request, db: DB, user: CurrentUser) -> UploadResult:
    """Process a bundled synthetic invoice, so visitors never need to upload real documents."""
    sample = _registry().get(sample_id)
    if sample is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sample not found")
    if user.role == Role.viewer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewers can't add documents")
    data = (SAMPLES_DIR / sample["file"]).read_bytes()
    doc, duplicate = await create_document(
        db, user, data, sample["filename"], DocumentSource.demo_sample
    )
    if not duplicate:
        await enqueue(request, doc.id, get_settings().default_backend)
    [summary] = await summaries_for(db, [doc])
    return UploadResult(document=summary, duplicate=duplicate)
