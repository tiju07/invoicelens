import hashlib
import secrets
import uuid

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from redis.asyncio import Redis

SESSION_COOKIE = "il_session"
_hasher = PasswordHasher()
# Verified against when the email is unknown, so login timing doesn't reveal which emails exist.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except VerificationError:
        return False


def _key(token: str) -> str:
    # Store only a hash of the token, so a Redis dump can't be replayed as cookies.
    return "session:" + hashlib.sha256(token.encode()).hexdigest()


async def create_session(redis: Redis, user_id: uuid.UUID, ttl_s: int) -> str:
    token = secrets.token_urlsafe(32)
    await redis.set(_key(token), str(user_id), ex=ttl_s)
    return token


async def resolve_session(redis: Redis, token: str) -> uuid.UUID | None:
    raw = await redis.get(_key(token))
    return uuid.UUID(raw) if raw else None


async def delete_session(redis: Redis, token: str) -> None:
    await redis.delete(_key(token))
