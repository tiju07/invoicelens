from typing import Any, ClassVar

import structlog
from arq import cron
from arq.connections import RedisSettings
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app import storage
from app.auth.personas import purge_expired_demo_users
from app.config import get_settings
from app.pipeline.process import process_document
from app.telemetry import configure_logging

log = structlog.get_logger()


async def startup(ctx: dict[str, Any]) -> None:
    configure_logging()
    ctx["engine"] = create_async_engine(get_settings().database_url, pool_pre_ping=True)
    ctx["sessionmaker"] = async_sessionmaker(ctx["engine"], expire_on_commit=False)
    ctx["redis_app"] = Redis.from_url(get_settings().redis_url, decode_responses=True)


async def shutdown(ctx: dict[str, Any]) -> None:
    await ctx["engine"].dispose()
    await ctx["redis_app"].aclose()


async def purge_demo(ctx: dict[str, Any]) -> None:
    async with ctx["sessionmaker"]() as db:
        n = await purge_expired_demo_users(
            db, get_settings().demo_upload_ttl_min, delete_files=storage.delete_prefix
        )
    log.info("purged_demo_users", count=n)


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    on_startup = startup
    on_shutdown = shutdown
    functions: ClassVar[list[Any]] = [process_document]
    job_timeout = get_settings().job_timeout_s
    max_tries = 4
    cron_jobs: ClassVar = [cron(purge_demo, minute=set(range(0, 60, 5)))]
