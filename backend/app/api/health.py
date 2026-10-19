from fastapi import APIRouter, HTTPException, status
from sqlalchemy import text

from app.deps import DB, RedisDep

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready")
async def ready(db: DB, redis: RedisDep) -> dict[str, str]:
    try:
        await db.execute(text("SELECT 1"))
        await redis.ping()
    except Exception as exc:  # any dependency failure means "not ready"
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Not ready") from exc
    return {"status": "ready"}
