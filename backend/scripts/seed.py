"""Create the owner account (or reset its password) from SEED_OWNER_EMAIL/SEED_OWNER_PASSWORD."""

import asyncio
import os
import sys

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.auth.security import hash_password
from app.config import get_settings
from app.models import Role, User


async def main() -> None:
    email = os.environ.get("SEED_OWNER_EMAIL", "").lower()
    password = os.environ.get("SEED_OWNER_PASSWORD", "")
    if not email or len(password) < 12:
        sys.exit("Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD (min 12 chars) in .env")
    engine = create_async_engine(get_settings().database_url)
    async with AsyncSession(engine) as db:
        user = await db.scalar(select(User).where(User.email == email)) or User(email=email)
        user.password_hash = hash_password(password)
        user.role = Role.owner
        user.is_demo = False
        db.add(user)
        await db.commit()
    await engine.dispose()
    print(f"Owner ready: {email}")


if __name__ == "__main__":
    asyncio.run(main())
