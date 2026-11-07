import os
from collections.abc import AsyncIterator, Iterator

import pytest
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from testcontainers.core.container import DockerContainer
from testcontainers.core.wait_strategies import HttpWaitStrategy
from testcontainers.postgres import PostgresContainer
from testcontainers.redis import RedisContainer

from alembic import command
from app.config import get_settings


@pytest.fixture(scope="session")
def _infra() -> Iterator[None]:
    with (
        PostgresContainer("postgres:16-alpine", driver="asyncpg") as pg,
        RedisContainer("redis:8.10-alpine") as rd,
        DockerContainer("chrislusf/seaweedfs:4.48")
        .with_command("server -dir=/data -s3 -s3.port=8333")
        .with_exposed_ports(8333)
        .waiting_for(HttpWaitStrategy(8333).for_status_code(403)) as s3,
    ):
        os.environ["DATABASE_URL"] = pg.get_connection_url()
        os.environ["REDIS_URL"] = (
            f"redis://{rd.get_container_host_ip()}:{rd.get_exposed_port(6379)}/0"
        )
        os.environ["S3_ENDPOINT"] = (
            f"http://{s3.get_container_host_ip()}:{s3.get_exposed_port(8333)}"
        )
        os.environ["S3_ACCESS_KEY"] = "test"
        os.environ["S3_SECRET_KEY"] = "test"
        os.environ["DEFAULT_BACKEND"] = "fake"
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
