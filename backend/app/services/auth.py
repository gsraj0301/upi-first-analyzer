"""Session, private-owner and account auth services."""

from __future__ import annotations

import re
from datetime import timedelta

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import (
    dummy_verify,
    generate_token,
    hash_password,
    hash_token,
    utcnow,
    verify_password,
)
from app.models.entities import Consent, Owner, SessionRecord, User
from app.services.audit import log_audit

PURPOSE = "reconcile_statements"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def validate_email(email: str) -> str:
    normalized = normalize_email(email)
    if len(normalized) > 254 or not _EMAIL_RE.match(normalized):
        raise AppError(422, "invalid_email", "Enter a valid email address.")
    return normalized


def validate_password(password: str) -> None:
    if not isinstance(password, str) or len(password) < 10:
        raise AppError(422, "password_too_short", "Use at least 10 characters for your password.")
    if len(password) > 128:
        raise AppError(422, "password_too_long", "Passwords can be at most 128 characters.")


def _new_session(db: Session, owner: Owner, expires_at) -> tuple[str, SessionRecord]:
    raw_token = generate_token()
    now = utcnow()
    record = SessionRecord(
        token_hash=hash_token(raw_token),
        owner_id=owner.id,
        csrf_secret=generate_token(32),
        created_at=now,
        expires_at=expires_at,
        last_seen_at=now,
    )
    db.add(record)
    return raw_token, record


def start_private_session(
    db: Session, settings: Settings, existing_owner: Owner | None = None
) -> tuple[Owner, str, SessionRecord]:
    now = utcnow()
    if (
        existing_owner is not None
        and existing_owner.kind == "private"
        and (existing_owner.expires_at is None or existing_owner.expires_at > now)
    ):
        db.query(SessionRecord).filter(SessionRecord.owner_id == existing_owner.id).delete(
            synchronize_session=False
        )
        owner = existing_owner
    else:
        owner = Owner(
            kind="private",
            expires_at=now + timedelta(hours=settings.private_session_ttl_hours),
            created_at=now,
        )
        db.add(owner)
        db.flush()
    assert owner.expires_at is not None
    raw_token, record = _new_session(db, owner, owner.expires_at)
    db.commit()
    return owner, raw_token, record


def register_account(
    db: Session,
    settings: Settings,
    *,
    email: str,
    password: str,
    current_owner: Owner | None = None,
) -> tuple[Owner, User, str, SessionRecord]:
    normalized = validate_email(email)
    validate_password(password)
    if db.query(User).filter(User.email == normalized).first() is not None:
        raise AppError(
            409,
            "email_taken",
            "An account with this email already exists. Try signing in instead.",
        )
    now = utcnow()
    password_hash = hash_password(password)
    if (
        current_owner is not None
        and current_owner.kind == "private"
        and (current_owner.expires_at is None or current_owner.expires_at > now)
    ):
        owner = current_owner
        owner.kind = "account"
        owner.expires_at = None
        db.query(SessionRecord).filter(SessionRecord.owner_id == owner.id).delete(
            synchronize_session=False
        )
    else:
        if current_owner is not None and current_owner.kind == "account":
            raise AppError(
                409,
                "already_authenticated",
                "You are already signed in. Sign out before creating another account.",
            )
        owner = Owner(kind="account", expires_at=None, created_at=now)
        db.add(owner)
        db.flush()

    user = User(
        owner_id=owner.id,
        email=normalized,
        password_hash=password_hash,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.flush()
    log_audit(db, owner.id, "auth.register", "user", user.id, {"mode": "account"})
    expires_at = now + timedelta(days=settings.account_session_ttl_days)
    raw_token, record = _new_session(db, owner, expires_at)
    db.commit()
    return owner, user, raw_token, record


def login_account(
    db: Session,
    settings: Settings,
    *,
    email: str,
    password: str,
    presented_session: SessionRecord | None = None,
) -> tuple[Owner, User, str, SessionRecord]:
    normalized = normalize_email(email)
    user = db.query(User).filter(User.email == normalized).first()
    if user is None:
        dummy_verify(password)
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    if not verify_password(user.password_hash, password):
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")

    if presented_session is not None:
        db.query(SessionRecord).filter(
            SessionRecord.token_hash == presented_session.token_hash
        ).delete(synchronize_session=False)

    owner = db.get(Owner, user.owner_id)
    if owner is None or owner.kind != "account":
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    now = utcnow()
    expires_at = now + timedelta(days=settings.account_session_ttl_days)
    raw_token, record = _new_session(db, owner, expires_at)
    log_audit(db, owner.id, "auth.login", "user", user.id, {"mode": "account"})
    db.commit()
    return owner, user, raw_token, record


def logout(db: Session, owner: Owner, session: SessionRecord) -> None:
    if owner.kind == "private":
        db.query(Owner).filter(Owner.id == owner.id).delete(synchronize_session=False)
        db.commit()
        return
    log_audit(db, owner.id, "auth.logout", "session", session.token_hash[:12])
    db.query(SessionRecord).filter(
        SessionRecord.token_hash == session.token_hash
    ).delete(synchronize_session=False)
    db.commit()


def ensure_consent(
    db: Session, owner: Owner, consent_version: str | None, settings: Settings
) -> Consent:
    """Require and record consent for the current notice version."""
    current = settings.consent_policy_version
    if consent_version is not None and consent_version.strip():
        if consent_version.strip() != current:
            raise AppError(
                422,
                "consent_version_mismatch",
                "The privacy notice was updated. Please review and accept the current notice "
                "to continue.",
                {"expected_version": current},
            )
    existing = (
        db.query(Consent)
        .filter(
            Consent.owner_id == owner.id,
            Consent.policy_version == current,
            Consent.purpose == PURPOSE,
            Consent.withdrawn_at.is_(None),
        )
        .first()
    )
    if existing is not None:
        return existing
    if consent_version is None or not consent_version.strip():
        raise AppError(
            422,
            "consent_required",
            "Please review and accept the privacy notice before uploading a statement.",
            {"consent_version": current},
        )
    consent = Consent(
        owner_id=owner.id,
        policy_version=current,
        purpose=PURPOSE,
        granted_at=utcnow(),
    )
    db.add(consent)
    log_audit(
        db,
        owner.id,
        "consent.granted",
        "consent",
        consent.id,
        {"policy_version": current, "purpose": PURPOSE},
    )
    db.commit()
    return consent


def delete_account(db: Session, owner: Owner, user: User | None, password: str) -> None:
    if owner.kind != "account" or user is None:
        raise AppError(
            400,
            "account_required",
            "Only an account can be deleted with a password. End your private session instead.",
        )
    if not verify_password(user.password_hash, password or ""):
        raise AppError(403, "invalid_password", "That password is incorrect.")
    db.query(Owner).filter(Owner.id == owner.id).delete(synchronize_session=False)
    db.commit()
