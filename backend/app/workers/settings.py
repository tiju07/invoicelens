from typing import Any, ClassVar

import structlog
from arq import cron
from arq.connections import RedisSettings
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.auth.personas import purge_expired_demo_users
from app.config import get_settings
from app.telemetry import configure_logging

log = structlog.get_logger()


async def startup(ctx: dict[str, Any]) -> None:
    configure_logging()
    ctx["engine"] = create_async_engine(get_settings().database_url, pool_pre_ping=True)
    ctx["sessionmaker"] = async_sessionmaker(ctx["engine"], expire_on_commit=False)


async def shutdown(ctx: dict[str, Any]) -> None:
    await ctx["engine"].dispose()


async def purge_demo(ctx: dict[str, Any]) -> None:
    async with ctx["sessionmaker"]() as db:
        n = await purge_expired_demo_users(db, get_settings().demo_upload_ttl_min)
    log.info("purged_demo_users", count=n)


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    on_startup = startup
    on_shutdown = shutdown
    functions: ClassVar[list[Any]] = []
    cron_jobs: ClassVar = [cron(purge_demo, minute=set(range(0, 60, 5)))]
