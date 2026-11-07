from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from arq import create_pool
from arq.connections import RedisSettings
from fastapi import FastAPI
from prometheus_client import make_asgi_app
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app import storage
from app.api import admin, documents, exports, health, meta, review, samples
from app.auth import routes as auth
from app.config import get_settings
from app.telemetry import configure_logging, configure_tracing, prometheus_middleware


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.sessionmaker = async_sessionmaker(engine, expire_on_commit=False)
        app.state.redis = Redis.from_url(settings.redis_url, decode_responses=True)
        app.state.arq = await create_pool(RedisSettings.from_dsn(settings.redis_url))
        if settings.environment == "development":
            await storage.ensure_bucket()  # cloud buckets are provisioned by infrastructure
        yield
        await app.state.arq.aclose()
        await app.state.redis.aclose()
        await engine.dispose()

    app = FastAPI(
        title=f"{settings.product_name} API",
        version="2.0.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        redoc_url=None,
    )
    for router in (
        health.router,
        auth.router,
        documents.router,
        review.router,
        exports.router,
        samples.router,
        admin.router,
        meta.router,
    ):
        app.include_router(router, prefix="/api")
    app.mount("/api/metrics", make_asgi_app())
    app.middleware("http")(prometheus_middleware)
    configure_tracing(app, engine, "invoicelens-api")
    return app


app = create_app()
