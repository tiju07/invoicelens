import secrets
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, Role, User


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


async def purge_expired_demo_users(
    db: AsyncSession,
    ttl_min: int,
    delete_files: Callable[[str], Awaitable[None]] | None = None,
) -> int:
    """Delete demo personas older than the TTL, their stored files, and (by cascade) their rows."""
    cutoff = datetime.now(UTC) - timedelta(minutes=ttl_min)
    if delete_files is not None:
        doc_ids = await db.scalars(
            select(Document.id)
            .join(User, User.id == Document.owner_id)
            .where(User.is_demo.is_(True), User.created_at < cutoff)
        )
        for doc_id in doc_ids:
            await delete_files(f"docs/{doc_id}/")
    result = await db.execute(
        delete(User).where(User.is_demo.is_(True), User.created_at < cutoff).returning(User.id)
    )
    await db.commit()
    return len(result.all())
