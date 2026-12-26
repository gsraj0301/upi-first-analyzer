"""Audit event helper (no PII in payloads)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models.entities import AuditEvent


def log_audit(
    db: Session,
    owner_id: str,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    detail: dict | None = None,
) -> AuditEvent:
    event = AuditEvent(
        owner_id=owner_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        detail_json=detail or {},
        created_at=utcnow(),
    )
    db.add(event)
    return event
