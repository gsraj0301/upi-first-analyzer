"""Session establishment and optional account auth routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.cookies import clear_session_cookie, set_session_cookie
from app.api.deps import (
    AuthContext,
    get_auth,
    get_optional_auth,
    purge_db,
    require_csrf,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import check_rate_limit
from app.core.security import iso_utc
from app.services import auth as auth_service

router = APIRouter(tags=["auth"])


class RegisterRequest(BaseModel):
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


def _client_ip(request: Request) -> str:
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _mode_payload(ctx: AuthContext, settings: Settings) -> dict:
    expires_at = (
        ctx.owner.expires_at if ctx.owner.kind == "private" else ctx.session.expires_at
    )
    payload: dict = {
        "mode": ctx.owner.kind,
        "expires_at": iso_utc(expires_at),
        "csrf_token": ctx.session.csrf_secret,
    }
    if ctx.owner.kind == "account" and ctx.user is not None:
        payload["user"] = {"email": ctx.user.email}
    return payload


@router.post("/session/private", status_code=201)
def create_private_session(
    request: Request,
    existing: AuthContext | None = Depends(get_optional_auth),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> JSONResponse:
    existing_owner = existing.owner if existing is not None else None
    if existing_owner is not None and existing_owner.kind == "account":
        if existing is not None:
            db.delete(existing.session)
            db.commit()
        existing_owner = None
    owner, raw_token, session = auth_service.start_private_session(
        db, settings, existing_owner
    )
    assert owner.expires_at is not None
    max_age = int(max(1, (owner.expires_at - session.created_at).total_seconds()))
    response = JSONResponse(
        status_code=201,
        content={
            "mode": "private",
            "expires_at": iso_utc(owner.expires_at),
            "csrf_token": session.csrf_secret,
        },
    )
    set_session_cookie(response, settings, raw_token, max_age)
    return response


@router.post("/auth/register", status_code=201)
def register(
    request: Request,
    body: RegisterRequest,
    existing: AuthContext | None = Depends(get_optional_auth),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> JSONResponse:
    ip = _client_ip(request)
    email_key = auth_service.normalize_email(body.email)[:254]
    check_rate_limit(
        f"register:ip:{ip}", settings.rate_limit_register_per_minute, 60
    )
    check_rate_limit(
        f"register:email:{email_key}", settings.rate_limit_register_per_minute, 60
    )
    owner, user, raw_token, session = auth_service.register_account(
        db,
        settings,
        email=body.email,
        password=body.password,
        current_owner=existing.owner if existing is not None else None,
    )
    _ = owner
    response = JSONResponse(
        status_code=201,
        content={
            "mode": "account",
            "user": {"email": user.email},
            "expires_at": iso_utc(session.expires_at),
            "csrf_token": session.csrf_secret,
        },
    )
    max_age = settings.account_session_ttl_days * 86400
    set_session_cookie(response, settings, raw_token, max_age)
    return response


@router.post("/auth/login")
def login(
    request: Request,
    body: LoginRequest,
    existing: AuthContext | None = Depends(get_optional_auth),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> JSONResponse:
    ip = _client_ip(request)
    email_key = auth_service.normalize_email(body.email)[:254]
    check_rate_limit(f"login:ip:{ip}", settings.rate_limit_login_per_minute, 60)
    check_rate_limit(f"login:email:{email_key}", settings.rate_limit_login_per_minute, 60)
    owner, user, raw_token, session = auth_service.login_account(
        db,
        settings,
        email=body.email,
        password=body.password,
        presented_session=existing.session if existing is not None else None,
    )
    _ = owner
    response = JSONResponse(
        status_code=200,
        content={
            "mode": "account",
            "user": {"email": user.email},
            "expires_at": iso_utc(session.expires_at),
            "csrf_token": session.csrf_secret,
        },
    )
    max_age = settings.account_session_ttl_days * 86400
    set_session_cookie(response, settings, raw_token, max_age)
    return response


@router.post("/auth/logout", status_code=204)
def logout(
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    auth_service.logout(db, ctx.owner, ctx.session)
    response = Response(status_code=204)
    clear_session_cookie(response, settings)
    return response


@router.get("/auth/me")
def me(ctx: AuthContext = Depends(get_auth)) -> dict:
    settings = get_settings()
    return _mode_payload(ctx, settings)
