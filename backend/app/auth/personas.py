import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Role, User


async def create_demo_user(db: AsyncSession) -> User:
    """Each demo visitor gets an isolated reviewer workspace, purged after the demo TTL."""
    user = User(
        email=f"demo-{secrets.token_hex(6)}@demo.invalid",
        password_hash=None,
        role=Role.reviewer,
        is_demo=True,
    )
    db.add(user)
    await db.commit()
    return user


async def purge_expired_demo_users(db: AsyncSession, ttl_min: int) -> int:
    """Delete demo personas older than the TTL; their documents cascade with them."""
    cutoff = datetime.now(UTC) - timedelta(minutes=ttl_min)
    result = await db.execute(
        delete(User).where(User.is_demo.is_(True), User.created_at < cutoff).returning(User.id)
    )
    await db.commit()
    return len(result.all())
