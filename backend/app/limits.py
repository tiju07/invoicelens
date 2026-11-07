"""Public-demo safety: per-IP rate limits and a daily spend cap, both kept in Redis."""

from datetime import UTC, datetime
from decimal import Decimal

from redis.asyncio import Redis


async def hit(redis: Redis, key: str, limit: int, window_s: int) -> bool:
    """Count one event in a fixed window; True while the caller is still under the limit."""
    async with redis.pipeline(transaction=True) as p:
        p.incr(key)
        p.expire(key, window_s, nx=True)
        count, _ = await p.execute()
    return int(count) <= limit


def _budget_key() -> str:
    return f"spend:{datetime.now(UTC):%Y-%m-%d}"


async def spent_today(redis: Redis) -> Decimal:
    raw = await redis.get(_budget_key())
    return Decimal(raw) if raw else Decimal(0)


async def add_spend(redis: Redis, usd: Decimal) -> None:
    key = _budget_key()
    await redis.incrbyfloat(key, float(usd))
    await redis.expire(key, 2 * 86400)
