"""Reconciliation run, group listing, and accept/reject decision routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth, purge_db, require_csrf
from app.core.config import Settings, get_settings
from app.services import reconciliations as rec_service

router = APIRouter(tags=["reconciliations"])


class RunCreateRequest(BaseModel):
    bank_document_id: str
    upi_document_id: str
    window_days: int | None = Field(default=None, ge=0, le=7)


class GroupDecisionRequest(BaseModel):
    decision: str


@router.post("/reconciliations", status_code=201)
def create_reconciliation(
    body: RunCreateRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    run = rec_service.create_run(
        db,
        ctx.owner,
        settings,
        bank_document_id=body.bank_document_id,
        upi_document_id=body.upi_document_id,
        window_days=body.window_days,
    )
    return rec_service.serialize_run_detail(db, run)


@router.get("/reconciliations")
def list_reconciliations(
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    runs = rec_service.list_runs(db, ctx.owner)
    return {"runs": [rec_service.serialize_run_summary(run) for run in runs]}


@router.get("/reconciliations/{run_id}")
def get_reconciliation(
    run_id: str,
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    run = rec_service.get_owned_run(db, ctx.owner, run_id)
    return rec_service.serialize_run_detail(db, run)


@router.get("/reconciliations/{run_id}/groups")
def list_reconciliation_groups(
    run_id: str,
    type_filter: str | None = Query(None, alias="type"),
    status: str | None = Query(None),
    reason: str | None = Query(None),
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    groups = rec_service.list_groups(
        db,
        ctx.owner,
        run_id,
        type_filter=type_filter,
        status_filter=status,
        reason_filter=reason,
    )
    return {"run_id": run_id, "count": len(groups), "groups": groups}


@router.post("/groups/{group_id}/decision")
def decide_group(
    group_id: str,
    body: GroupDecisionRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    group = rec_service.decide_group(db, ctx.owner, group_id, body.decision)
    return rec_service.serialize_group(db, group)
