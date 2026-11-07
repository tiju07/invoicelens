"""End-to-end API flows on real Postgres, Redis and S3 (testcontainers), with the fake backend."""

import json
from collections.abc import AsyncIterator
from decimal import Decimal
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app import events, storage
from app.auth.personas import purge_expired_demo_users
from app.auth.security import hash_password
from app.backends.fake import SAMPLES_DIR
from app.config import get_settings
from app.models import Role, User
from app.pipeline.process import process_document

SAMPLES = {s["id"]: s for s in json.loads((SAMPLES_DIR / "samples.json").read_text())}


def sample_where(key: str) -> dict[str, Any]:
    return next(s for s in SAMPLES.values() if s[key])


def clean_sample() -> dict[str, Any]:
    return next(
        s for s in SAMPLES.values() if not s["first_pass_misreads"] and not s["persistent_misreads"]
    )


@pytest.fixture
async def demo(app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        assert (await c.post("/api/auth/demo")).status_code == 200
        yield c


async def make_user(app: FastAPI, email: str, role: Role) -> AsyncClient:
    async with app.state.sessionmaker() as db:
        db.add(User(email=email, password_hash=hash_password("long-enough-pass"), role=role))
        await db.commit()
    c = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    r = await c.post("/api/auth/login", json={"email": email, "password": "long-enough-pass"})
    assert r.status_code == 200
    return c


async def upload(client: AsyncClient, sample: dict[str, Any], **params: str) -> dict[str, Any]:
    data = (SAMPLES_DIR / sample["file"]).read_bytes()
    r = await client.post(
        "/api/documents", files={"file": (sample["filename"], data)}, params=params
    )
    assert r.status_code in (200, 201), r.text
    result: dict[str, Any] = r.json()
    return result


async def process(app: FastAPI, doc_id: str, backend: str = "fake") -> None:
    ctx = {"sessionmaker": app.state.sessionmaker, "redis_app": app.state.redis, "job_try": 1}
    await process_document(ctx, doc_id, backend)


async def test_review_flow_from_upload_to_export(app: FastAPI, demo: AsyncClient) -> None:
    sample = sample_where("persistent_misreads")
    doc = (await upload(demo, sample))["document"]
    assert doc["status"] == "queued"
    await process(app, doc["id"])

    detail = (await demo.get(f"/api/documents/{doc['id']}")).json()
    assert detail["status"] == "needs_review"
    ext = detail["extraction"]
    assert any(not c["ok"] and c["severity"] == "error" for c in ext["checks"])
    assert detail["page_list"][0]["kind"] == "invoice"

    queue = (await demo.get("/api/review/queue")).json()
    assert queue["counts"]["needs_review"] == 1
    assert queue["items"][0]["id"] == doc["id"]

    # Exports refuse unapproved data.
    assert (await demo.get(f"/api/exports/{doc['id']}")).status_code == 409

    review = await demo.post(
        "/api/reviews",
        json={
            "extraction_id": ext["id"],
            "corrected": sample["label"],
            "approve": True,
            "duration_s": 42,
        },
    )
    assert review.status_code == 201, review.text
    body = review.json()
    assert body["approved"] is True
    assert set(body["fields_changed"]) == set(sample["persistent_misreads"])
    assert all(c["ok"] for c in body["checks"])

    detail = (await demo.get(f"/api/documents/{doc['id']}")).json()
    assert detail["status"] == "approved"
    assert detail["grand_total"] == sample["label"]["grand_total"]

    csv = await demo.get(f"/api/exports/{doc['id']}", params={"format": "csv"})
    assert csv.status_code == 200
    assert sample["label"]["invoice_number"] in csv.text
    assert len(csv.text.strip().splitlines()) == 1 + len(sample["label"]["line_items"])
    exported = (await demo.get(f"/api/exports/{doc['id']}")).json()
    assert exported[0]["supplier"]["gstin"] == sample["label"]["supplier"]["gstin"]


async def test_repairable_sample_is_auto_approved(app: FastAPI, demo: AsyncClient) -> None:
    doc = (await upload(demo, sample_where("first_pass_misreads")))["document"]
    await process(app, doc["id"])
    detail = (await demo.get(f"/api/documents/{doc['id']}")).json()
    assert detail["status"] == "approved"
    assert detail["extraction"]["repaired"] is True
    assert detail["extraction"]["first_pass_errors"] > 0


async def test_events_replay_and_finished_documents(app: FastAPI, demo: AsyncClient) -> None:
    doc = (await upload(demo, clean_sample()))["document"]
    await process(app, doc["id"])
    import uuid

    seen = [e["event"] async for e in events.stream(app.state.redis, uuid.UUID(doc["id"]))]
    assert seen[0] == "stage"
    assert seen[-1] == "routed"
    async with demo.stream("GET", f"/api/documents/{doc['id']}/events") as r:
        text = "".join([chunk async for chunk in r.aiter_text()])
    assert "event: routed" in text


async def test_uploads_are_deduplicated_and_validated(demo: AsyncClient) -> None:
    sample = clean_sample()
    first = await upload(demo, sample)
    again = await upload(demo, sample)
    assert again["duplicate"] is True
    assert again["document"]["id"] == first["document"]["id"]

    r = await demo.post("/api/documents", files={"file": ("x.pdf", b"<script>alert(1)</script>")})
    assert r.status_code == 422
    big = b"%PDF" + b"0" * (get_settings().max_upload_mb * 1024 * 1024)
    r = await demo.post("/api/documents", files={"file": ("big.pdf", big)})
    assert r.status_code == 413


async def test_documents_are_private_to_their_owner(app: FastAPI, demo: AsyncClient) -> None:
    doc = (await upload(demo, clean_sample()))["document"]
    await process(app, doc["id"])
    img = await demo.get(f"/api/documents/{doc['id']}/pages/1/image")
    assert img.status_code == 200
    assert img.headers["content-type"] == "image/jpeg"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as other:
        await other.post("/api/auth/demo")
        assert (await other.get(f"/api/documents/{doc['id']}")).status_code == 404
        assert (await other.get(f"/api/documents/{doc['id']}/pages/1/image")).status_code == 404
        assert (await other.get("/api/documents")).json()["items"] == []


async def test_roles(app: FastAPI, demo: AsyncClient) -> None:
    doc = (await upload(demo, clean_sample()))["document"]
    # Demo personas are reviewers: no backend choice, no re-runs, no flywheel.
    r = await demo.post(f"/api/documents/{doc['id']}/extract", json={"backend": "fake"})
    assert r.status_code == 403
    assert (await demo.get("/api/models")).status_code == 403
    assert (await demo.post("/api/datasets/export")).status_code == 403

    viewer = await make_user(app, "viewer@example.com", Role.viewer)
    sample = clean_sample()
    r = await viewer.post(
        "/api/documents", files={"file": ("a.pdf", (SAMPLES_DIR / sample["file"]).read_bytes())}
    )
    assert r.status_code == 403
    await viewer.aclose()

    owner = await make_user(app, "boss@example.com", Role.owner)
    own_doc = (await upload(owner, sample, backend="fake"))["document"]
    r = await owner.post(f"/api/documents/{own_doc['id']}/extract", json={"backend": "fake"})
    assert r.status_code == 202
    assert (await owner.get("/api/models")).status_code == 200
    await owner.aclose()


async def test_demo_rate_limit_and_budget(
    app: FastAPI, demo: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await app.state.redis.flushdb()  # fresh rate-limit window for this test
    await demo.post("/api/auth/demo")  # sessions were flushed too
    monkeypatch.setattr(get_settings(), "rate_limit_uploads_per_hour", 2)
    samples = list(SAMPLES.values())
    for s in samples[:2]:
        await upload(demo, s)
    r = await demo.post(
        "/api/documents", files={"file": ("c.pdf", (SAMPLES_DIR / samples[2]["file"]).read_bytes())}
    )
    assert r.status_code == 429

    monkeypatch.setattr(get_settings(), "daily_budget_usd", Decimal(0))
    doc_id = (await demo.get("/api/documents")).json()["items"][0]["id"]
    await process(app, doc_id, backend="anthropic_vlm")
    detail = (await demo.get(f"/api/documents/{doc_id}")).json()
    assert detail["status"] == "failed"
    assert (await demo.get("/api/limits")).json()["budget_exhausted"] is True


async def test_samples_and_delete(app: FastAPI, demo: AsyncClient) -> None:
    listed = (await demo.get("/api/samples")).json()
    assert len(listed) == len(SAMPLES)
    thumb = await demo.get(f"/api/samples/{listed[0]['id']}/thumbnail")
    assert thumb.headers["content-type"] == "image/jpeg"
    used = await demo.post(f"/api/samples/{listed[0]['id']}/use")
    assert used.status_code == 201
    doc = used.json()["document"]
    assert doc["source"] == "demo_sample"
    await process(app, doc["id"])
    assert (await demo.delete(f"/api/documents/{doc['id']}")).status_code == 204
    assert (await demo.get(f"/api/documents/{doc['id']}")).status_code == 404
    with pytest.raises(Exception, match=r"NoSuchKey|Not Found|404"):
        await storage.get(f"docs/{doc['id']}/original")


async def test_demo_purge_removes_files(app: FastAPI, demo: AsyncClient) -> None:
    doc = (await upload(demo, clean_sample()))["document"]
    async with app.state.sessionmaker() as db:
        await purge_expired_demo_users(db, ttl_min=-1, delete_files=storage.delete_prefix)
    with pytest.raises(Exception, match=r"NoSuchKey|Not Found|404"):
        await storage.get(f"docs/{doc['id']}/original")
