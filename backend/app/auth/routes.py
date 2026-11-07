import uuid
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app import limits
from app.auth.personas import create_demo_user
from app.auth.security import SESSION_COOKIE, create_session, delete_session, verify_password
from app.config import get_settings
from app.deps import DB, CurrentUser, RedisDep
from app.models import Role, User

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class Me(BaseModel):
    id: uuid.UUID
    email: str
    role: Role
    is_demo: bool


def _me(user: User) -> Me:
    return Me(id=user.id, email=user.email, role=user.role, is_demo=user.is_demo)


async def _start_session(response: Response, redis: RedisDep, user: User, ttl_s: int) -> None:
    token = await create_session(redis, user.id, ttl_s)
    # SameSite=Lax + HttpOnly: no cross-site POSTs carry the cookie, and JS can't read it.
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=ttl_s,
        httponly=True,
        secure=get_settings().secure_cookies,
        samesite="lax",
        path="/",
    )


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response, db: DB, redis: RedisDep) -> Me:
    ip = request.client.host if request.client else "unknown"
    if not await limits.hit(
        redis, f"rl:login:{ip}", get_settings().rate_limit_logins_per_15min, 900
    ):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many sign-in attempts. Try later."
        )
    user = await db.scalar(select(User).where(User.email == body.email.lower()))
    ok = await run_in_threadpool(
        verify_password, user.password_hash if user else None, body.password
    )
    if user is None or not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    await _start_session(response, redis, user, get_settings().session_ttl_hours * 3600)
    return _me(user)


@router.post("/demo")
async def demo(response: Response, db: DB, redis: RedisDep) -> Me:
    settings = get_settings()
    if not settings.demo_login_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Demo login is disabled")
    user = await create_demo_user(db)
    await _start_session(response, redis, user, settings.demo_upload_ttl_min * 60)
    return _me(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    redis: RedisDep,
    token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> None:
    if token:
        await delete_session(redis, token)
    response.delete_cookie(SESSION_COOKIE, path="/")


@router.get("/me")
async def me(user: CurrentUser) -> Me:
    return _me(user)
