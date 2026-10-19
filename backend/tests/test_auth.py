from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select, update

from app.auth.personas import purge_expired_demo_users
from app.auth.security import hash_password
from app.config import get_settings
from app.models import Role, User

PASSWORD = "correct-horse-battery"


@pytest.fixture(scope="module")
async def owner(app: FastAPI) -> User:
    async with app.state.sessionmaker() as db:
        user = User(
            email="owner@example.com", password_hash=hash_password(PASSWORD), role=Role.owner
        )
        db.add(user)
        await db.commit()
        return user


async def test_login_me_logout(client: AsyncClient, owner: User) -> None:
    r = await client.post(
        "/api/auth/login", json={"email": "Owner@Example.com", "password": PASSWORD}
    )
    assert r.status_code == 200
    assert r.json()["role"] == "owner"
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=lax" in cookie

    me = await client.get("/api/auth/me")
    assert me.json()["email"] == "owner@example.com"

    token = client.cookies["il_session"]
    assert (await client.post("/api/auth/logout")).status_code == 204
    # The old token must be dead server-side, not just cleared from the browser.
    client.cookies.set("il_session", token)
    assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.parametrize(
    ("email", "password"),
    [("owner@example.com", "wrong-password"), ("nobody@example.com", PASSWORD)],
)
async def test_login_rejects_bad_credentials(
    client: AsyncClient, owner: User, email: str, password: str
) -> None:
    r = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 401
    assert "set-cookie" not in r.headers


async def test_me_requires_session(client: AsyncClient) -> None:
    assert (await client.get("/api/auth/me")).status_code == 401
    client.cookies.set("il_session", "forged")
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_demo_persona_is_isolated_reviewer(client: AsyncClient) -> None:
    a = (await client.post("/api/auth/demo")).json()
    b = (await client.post("/api/auth/demo")).json()
    assert a["role"] == "reviewer"
    assert a["is_demo"] is True
    assert a["id"] != b["id"]
    assert (await client.get("/api/auth/me")).json()["id"] == b["id"]


async def test_demo_login_can_be_disabled(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", False)
    assert (await client.post("/api/auth/demo")).status_code == 403


async def test_purge_removes_only_expired_demo_users(app: FastAPI, owner: User) -> None:
    async with app.state.sessionmaker() as db:
        fresh = User(email="fresh@demo.invalid", role=Role.reviewer, is_demo=True)
        old = User(email="old@demo.invalid", role=Role.reviewer, is_demo=True)
        db.add_all([fresh, old])
        await db.commit()
        await db.execute(
            update(User)
            .where(User.id.in_([old.id, owner.id]))
            .values(created_at=datetime.now(UTC) - timedelta(hours=2))
        )
        await db.commit()

        await purge_expired_demo_users(db, ttl_min=60)

        remaining = set(await db.scalars(select(User.email)))
    assert "old@demo.invalid" not in remaining
    assert {"fresh@demo.invalid", "owner@example.com"} <= remaining


async def test_health_and_ready(client: AsyncClient) -> None:
    assert (await client.get("/api/health")).json() == {"status": "ok"}
    assert (await client.get("/api/ready")).status_code == 200
    metrics = await client.get("/api/metrics/")
    assert "http_request_duration_seconds" in metrics.text
