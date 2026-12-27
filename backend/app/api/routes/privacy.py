"""Privacy summary, deletion, audit log and account deletion routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.cookies import clear_session_cookie
from app.api.deps import AuthContext, get_auth, purge_db, require_csrf
from app.core.config import Settings, get_settings
from app.core.security import iso_utc
from app.models.entities import (
    AuditEvent,
    Consent,
    Document,
    FeeFinding,
    ImportRow,
    ReconciliationRun,
    Transaction,
    UserCategoryRule,
)
from app.services import documents as doc_service
from app.services.auth import PURPOSE, delete_account

router = APIRouter(tags=["privacy"])

SUBPROCESSORS = [
    {"name": "Render", "purpose": "Application hosting", "region": "Singapore"},
    {"name": "Neon", "purpose": "Managed database", "region": "Singapore"},
]


class AccountDeleteRequest(BaseModel):
    password: str


@router.get("/privacy/summary")
def privacy_summary(
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    owner = ctx.owner
    docs = (
        db.query(Document)
        .filter(Document.owner_id == owner.id)
        .order_by(Document.created_at.desc())
        .all()
    )
    count_rows = (
        db.query(func.count(ImportRow.id)).filter(ImportRow.owner_id == owner.id).scalar() or 0
    )
    count_txns = (
        db.query(func.count(Transaction.id))
        .filter(Transaction.owner_id == owner.id)
        .scalar()
        or 0
    )
    count_rules = (
        db.query(func.count(UserCategoryRule.id))
        .filter(UserCategoryRule.owner_id == owner.id)
        .scalar()
        or 0
    )
    count_audit = (
        db.query(func.count(AuditEvent.id)).filter(AuditEvent.owner_id == owner.id).scalar() or 0
    )
    count_runs = (
        db.query(func.count(ReconciliationRun.id))
        .filter(ReconciliationRun.owner_id == owner.id)
        .scalar()
        or 0
    )
    count_fees = (
        db.query(func.count(FeeFinding.id))
        .filter(FeeFinding.owner_id == owner.id)
        .scalar()
        or 0
    )
    consents = (
        db.query(Consent)
        .filter(Consent.owner_id == owner.id)
        .order_by(Consent.granted_at.desc())
        .all()
    )
    active_consent = next(
        (
            c
            for c in consents
            if c.policy_version == settings.consent_policy_version
            and c.purpose == PURPOSE
            and c.withdrawn_at is None
        ),
        None,
    )
    payload: dict = {
        "mode": owner.kind,
        "session_expires_at": iso_utc(ctx.session.expires_at),
        "data_expires_at": iso_utc(owner.expires_at) if owner.kind == "private" else None,
        "region": settings.data_region,
        "subprocessors": SUBPROCESSORS,
        "retention": {
            "private_session_ttl_hours": settings.private_session_ttl_hours,
            "account_retention_days": settings.account_retention_days,
            "account_session_ttl_days": settings.account_session_ttl_days,
        },
        "counts": {
            "documents": len(docs),
            "import_rows": int(count_rows),
            "transactions": int(count_txns),
            "reconciliation_runs": int(count_runs),
            "fee_findings": int(count_fees),
            "category_rules": int(count_rules),
            "consents": len(consents),
            "audit_events": int(count_audit),
        },
        "documents": [doc_service.serialize_document(doc) for doc in docs],
        "consent": {
            "policy_version": settings.consent_policy_version,
            "purpose": PURPOSE,
            "active": active_consent is not None,
            "granted_at": iso_utc(active_consent.granted_at) if active_consent else None,
        },
        "consent_history": [
            {
                "id": c.id,
                "policy_version": c.policy_version,
                "purpose": c.purpose,
                "granted_at": iso_utc(c.granted_at),
                "withdrawn_at": iso_utc(c.withdrawn_at),
            }
            for c in consents
        ],
        "user": {"email": ctx.user.email} if ctx.user is not None else None,
    }
    return payload


@router.post("/privacy/delete-all")
def privacy_delete_all(
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    deleted = doc_service.delete_all_data(db, ctx.owner)
    return {"deleted": deleted}


@router.delete("/account", status_code=204)
def delete_account_route(
    body: AccountDeleteRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    delete_account(db, ctx.owner, ctx.user, body.password)
    response = Response(status_code=204)
    clear_session_cookie(response, settings)
    return response


@router.get("/audit")
def audit_log(
    limit: int = Query(50, ge=1, le=200),
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    events = (
        db.query(AuditEvent)
        .filter(AuditEvent.owner_id == ctx.owner.id)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .limit(limit)
        .all()
    )
    return {
        "events": [
            {
                "id": event.id,
                "action": event.action,
                "entity_type": event.entity_type,
                "entity_id": event.entity_id,
                "detail": event.detail_json or {},
                "created_at": iso_utc(event.created_at),
            }
            for event in events
        ]
    }
