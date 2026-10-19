import os
from collections.abc import AsyncIterator, Iterator

import pytest
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from testcontainers.postgres import PostgresContainer
from testcontainers.redis import RedisContainer

from alembic import command
from app.config import get_settings


@pytest.fixture(scope="session")
def _infra() -> Iterator[None]:
    with (
        PostgresContainer("postgres:16-alpine", driver="asyncpg") as pg,
        RedisContainer("redis:7-alpine") as rd,
    ):
        os.environ["DATABASE_URL"] = pg.get_connection_url()
        os.environ["REDIS_URL"] = (
            f"redis://{rd.get_container_host_ip()}:{rd.get_exposed_port(6379)}/0"
        )
        get_settings.cache_clear()
        command.upgrade(Config("alembic.ini"), "head")
        yield


@pytest.fixture(scope="session")
async def app(_infra: None) -> AsyncIterator[FastAPI]:
    from app.main import create_app

    application = create_app()
    async with application.router.lifespan_context(application):
        yield application


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
