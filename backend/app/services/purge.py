"""Lazy purge of expired sessions, private owners and documents (idempotent)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models.entities import Document, Owner, SessionRecord


def purge_expired(db: Session) -> dict[str, int]:
    now = utcnow()
    docs_deleted = (
        db.query(Document)
        .filter(Document.expires_at.is_not(None), Document.expires_at <= now)
        .delete(synchronize_session=False)
    )
    owners_deleted = (
        db.query(Owner)
        .filter(Owner.expires_at.is_not(None), Owner.expires_at <= now)
        .delete(synchronize_session=False)
    )
    sessions_deleted = (
        db.query(SessionRecord)
        .filter(SessionRecord.expires_at <= now)
        .delete(synchronize_session=False)
    )
    if docs_deleted or owners_deleted or sessions_deleted:
        db.commit()
    return {
        "documents": int(docs_deleted or 0),
        "owners": int(owners_deleted or 0),
        "sessions": int(sessions_deleted or 0),
    }
