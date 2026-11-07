import json
from typing import Any

from fastapi import APIRouter

from app import limits
from app.backends import get_backend
from app.backends.base import BackendUnavailableError
from app.config import BACKENDS, get_settings
from app.deps import CurrentUser, RedisDep
from app.schemas.api import BackendInfo, Limits

router = APIRouter(tags=["meta"])


@router.get("/limits")
async def get_limits(user: CurrentUser, redis: RedisDep) -> Limits:
    s = get_settings()
    infos = []
    for name in BACKENDS:
        try:
            get_backend(name)
            infos.append(BackendInfo(name=name, available=True, reason=None))
        except BackendUnavailableError as e:
            infos.append(BackendInfo(name=name, available=False, reason=str(e)))
    return Limits(
        max_upload_mb=s.max_upload_mb,
        max_pages=s.max_pages_demo if user.is_demo else s.max_pages,
        budget_exhausted=user.is_demo and await limits.spent_today(redis) >= s.daily_budget_usd,
        default_backend=s.default_backend,
        backends=infos,
    )


@router.get("/benchmarks/summary")
async def benchmark_summary() -> dict[str, Any]:
    """Committed benchmark results (evals/results/summary.json); empty until a run is published."""
    path = get_settings().benchmarks_path
    if not path.exists():
        return {"available": False}
    data: dict[str, Any] = json.loads(path.read_text())
    return {"available": True, **data}
