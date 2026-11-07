"""Processing-stage events for the UI: Redis pub/sub for live delivery plus a short replay list,
so a browser that connects late (or reconnects) still sees every stage of its document."""

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

from redis.asyncio import Redis

REPLAY_TTL_S = 3600
STAGES = ("stage", "extracted", "validated", "repaired", "routed", "error")
TERMINAL = {"routed", "error"}


def _channel(document_id: uuid.UUID) -> str:
    return f"doc-events:{document_id}"


async def publish(redis: Redis, document_id: uuid.UUID, event: str, **data: Any) -> None:
    payload = json.dumps({"event": event, "data": data}, default=str)
    key = _channel(document_id)
    async with redis.pipeline(transaction=False) as p:
        p.rpush(f"{key}:log", payload)
        p.expire(f"{key}:log", REPLAY_TTL_S)
        p.publish(key, payload)
        await p.execute()


async def reset(redis: Redis, document_id: uuid.UUID) -> None:
    await redis.delete(f"{_channel(document_id)}:log")


async def stream(redis: Redis, document_id: uuid.UUID) -> AsyncIterator[dict[str, Any]]:
    """Replay past events, then follow live ones until a terminal event."""
    key = _channel(document_id)
    pubsub = redis.pubsub()
    await pubsub.subscribe(key)  # subscribe before replaying so nothing slips between the two
    try:
        seen = 0
        # redis-py types sync and async clients with one union return type, hence the ignores.
        for raw in await redis.lrange(f"{key}:log", 0, -1):  # type: ignore[misc]
            seen += 1
            event: dict[str, Any] = json.loads(raw)
            yield event
            if event["event"] in TERMINAL:
                return
        async for message in pubsub.listen():
            if message["type"] != "message":
                continue
            event = json.loads(message["data"])
            # Skip events already replayed from the log.
            if seen and await redis.llen(f"{key}:log") <= seen:  # type: ignore[misc]
                continue
            seen += 1
            yield event
            if event["event"] in TERMINAL:
                return
    finally:
        await pubsub.unsubscribe(key)
        await pubsub.aclose()  # type: ignore[no-untyped-call]
