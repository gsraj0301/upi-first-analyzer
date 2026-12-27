"""Category taxonomy, user rule CRUD, and transaction override routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth, purge_db, require_csrf
from app.core.config import Settings, get_settings
from app.services import categories as category_service
from app.services import documents as doc_service

router = APIRouter(tags=["categories"])


class RuleCreateRequest(BaseModel):
    field: str
    pattern: str
    category_id: str
    priority: int = 0


class SaveRuleRequest(BaseModel):
    field: str
    pattern: str


class CategoryPatchRequest(BaseModel):
    category_id: str
    save_rule: SaveRuleRequest | None = None


@router.get("/categories")
def get_categories(
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    payload = category_service.taxonomy_payload(db, ctx.owner, settings.ruleset_version)
    payload["category_summary"] = category_service.category_summary(db, ctx.owner)
    return payload


@router.get("/transactions")
def list_transactions(
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    txns = category_service.list_transactions(db, ctx.owner)
    return {
        "count": len(txns),
        "transactions": [doc_service.serialize_txn(txn) for txn in txns],
    }


@router.get("/category-rules")
def list_category_rules(
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    rules = category_service.list_rules(db, ctx.owner)
    return {"rules": [category_service.serialize_rule(rule) for rule in rules]}


@router.post("/category-rules", status_code=201)
def create_category_rule(
    body: RuleCreateRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    rule = category_service.create_rule(
        db,
        ctx.owner,
        field=body.field,
        pattern=body.pattern,
        category_id=body.category_id,
        priority=body.priority,
    )
    return category_service.serialize_rule(rule)


@router.delete("/category-rules/{rule_id}", status_code=204)
def delete_category_rule(
    rule_id: str,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> Response:
    category_service.delete_rule(db, ctx.owner, rule_id)
    return Response(status_code=204)


@router.patch("/transactions/{transaction_id}/category")
def patch_transaction_category(
    transaction_id: str,
    body: CategoryPatchRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    txn, saved_rule = category_service.override_transaction_category(
        db,
        ctx.owner,
        transaction_id,
        category_id=body.category_id,
        save_rule=body.save_rule.model_dump() if body.save_rule is not None else None,
    )
    return {
        "transaction": doc_service.serialize_txn(txn),
        "category_summary": category_service.category_summary(db, ctx.owner),
        "saved_rule": (
            category_service.serialize_rule(saved_rule) if saved_rule is not None else None
        ),
    }
