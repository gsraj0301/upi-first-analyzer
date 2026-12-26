"""Shared API dependencies: lazy purge, auth resolution, CSRF enforcement."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import csrf_matches, hash_token, utcnow
from app.db.session import get_db
from app.models.entities import Owner, SessionRecord, User
from app.services.purge import purge_expired


@dataclass
class AuthContext:
    owner: Owner
    session: SessionRecord
    user: User | None


def purge_db(db: Session = Depends(get_db)) -> Session:
    purge_expired(db)
    return db


def resolve_auth(request: Request, db: Session, settings: Settings) -> AuthContext | None:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        return None
    session = db.get(SessionRecord, hash_token(raw_token))
    if session is None:
        return None
    now = utcnow()
    if session.expires_at <= now:
        return None
    owner = db.get(Owner, session.owner_id)
    if owner is None:
        return None
    if owner.expires_at is not None and owner.expires_at <= now:
        return None
    session.last_seen_at = now
    if owner.kind == "account":
        rolling = now + timedelta(days=settings.account_session_ttl_days)
        if rolling > session.expires_at:
            session.expires_at = rolling
    db.commit()
    user = None
    if owner.kind == "account":
        user = db.query(User).filter(User.owner_id == owner.id).first()
    return AuthContext(owner=owner, session=session, user=user)


def get_optional_auth(
    request: Request,
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> AuthContext | None:
    return resolve_auth(request, db, settings)


def get_auth(
    request: Request,
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> AuthContext:
    ctx = resolve_auth(request, db, settings)
    if ctx is None:
        raise AppError(
            401,
            "not_authenticated",
            "Your session has ended. Start a new session to continue.",
        )
    return ctx


def require_csrf(
    request: Request,
    ctx: AuthContext = Depends(get_auth),
) -> AuthContext:
    provided = request.headers.get("X-CSRF-Token")
    if not csrf_matches(ctx.session.csrf_secret, provided):
        raise AppError(
            403,
            "csrf_invalid",
            "Your session security token was missing or invalid. Refresh the page and try again.",
        )
    return ctx
