"""Category taxonomy responses, user rule CRUD, and transaction overrides."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.analysis.categories import CATEGORY_LABELS, CATEGORY_ORDER
from app.core.errors import AppError
from app.core.security import iso_utc, utcnow
from app.models.entities import Owner, Transaction, UserCategoryRule
from app.services.audit import log_audit

RULE_FIELDS = ("counterparty", "narration", "vpa")


def serialize_rule(rule: UserCategoryRule) -> dict:
    return {
        "id": rule.id,
        "field": rule.field,
        "pattern": rule.pattern,
        "category_id": rule.category_id,
        "priority": rule.priority,
        "created_at": iso_utc(rule.created_at),
    }


def taxonomy_payload(db: Session, owner: Owner, ruleset_version: str) -> dict:
    rules = (
        db.query(UserCategoryRule)
        .filter(UserCategoryRule.owner_id == owner.id)
        .order_by(
            UserCategoryRule.priority.asc(),
            UserCategoryRule.created_at.desc(),
            UserCategoryRule.id.desc(),
        )
        .all()
    )
    return {
        "ruleset_version": ruleset_version,
        "categories": [
            {"id": category_id, "label": CATEGORY_LABELS[category_id]}
            for category_id in CATEGORY_ORDER
        ],
        "user_rules": [serialize_rule(rule) for rule in rules],
    }


def _validate_rule(
    field: str, pattern: str, category_id: str, priority: int
) -> tuple[str, str, str, int]:
    if field not in RULE_FIELDS:
        raise AppError(
            422,
            "invalid_rule",
            "Rule field must be counterparty, narration, or vpa.",
            {"allowed_fields": list(RULE_FIELDS)},
        )
    cleaned = (pattern or "").strip()
    if not cleaned:
        raise AppError(422, "invalid_rule", "Rule pattern cannot be empty.")
    if len(cleaned) > 255:
        raise AppError(422, "invalid_rule", "Rule pattern must be 255 characters or fewer.")
    if category_id not in CATEGORY_LABELS:
        raise AppError(422, "invalid_category", "Choose a category from the taxonomy.")
    if priority < -100 or priority > 100:
        raise AppError(422, "invalid_rule", "Rule priority must be between -100 and 100.")
    return field, cleaned, category_id, priority


def list_rules(db: Session, owner: Owner) -> list[UserCategoryRule]:
    return (
        db.query(UserCategoryRule)
        .filter(UserCategoryRule.owner_id == owner.id)
        .order_by(
            UserCategoryRule.priority.asc(),
            UserCategoryRule.created_at.desc(),
            UserCategoryRule.id.desc(),
        )
        .all()
    )


def create_rule(
    db: Session,
    owner: Owner,
    *,
    field: str,
    pattern: str,
    category_id: str,
    priority: int = 0,
) -> UserCategoryRule:
    field, cleaned, category_id, priority = _validate_rule(field, pattern, category_id, priority)
    rule = UserCategoryRule(
        owner_id=owner.id,
        field=field,
        pattern=cleaned,
        category_id=category_id,
        priority=priority,
        created_at=utcnow(),
    )
    db.add(rule)
    db.flush()
    log_audit(
        db,
        owner.id,
        "category_rule.created",
        "user_category_rule",
        rule.id,
        {"field": field, "category_id": category_id, "priority": priority},
    )
    db.commit()
    db.refresh(rule)
    return rule


def delete_rule(db: Session, owner: Owner, rule_id: str) -> None:
    rule = (
        db.query(UserCategoryRule)
        .filter(UserCategoryRule.id == rule_id, UserCategoryRule.owner_id == owner.id)
        .first()
    )
    if rule is None:
        raise AppError(404, "not_found", "Category rule not found.")
    log_audit(
        db,
        owner.id,
        "category_rule.deleted",
        "user_category_rule",
        rule.id,
        {"field": rule.field, "category_id": rule.category_id},
    )
    db.delete(rule)
    db.commit()


def _owned_transaction(db: Session, owner: Owner, transaction_id: str) -> Transaction:
    txn = (
        db.query(Transaction)
        .filter(Transaction.id == transaction_id, Transaction.owner_id == owner.id)
        .first()
    )
    if txn is None:
        raise AppError(404, "not_found", "Transaction not found.")
    return txn


def override_transaction_category(
    db: Session,
    owner: Owner,
    transaction_id: str,
    *,
    category_id: str,
    save_rule: dict | None = None,
) -> tuple[Transaction, UserCategoryRule | None]:
    if category_id not in CATEGORY_LABELS:
        raise AppError(422, "invalid_category", "Choose a category from the taxonomy.")
    txn = _owned_transaction(db, owner, transaction_id)
    old_category = txn.category_id
    saved_rule: UserCategoryRule | None = None
    if save_rule is not None:
        if not isinstance(save_rule, dict):
            raise AppError(
                422, "invalid_rule", "save_rule must include field and pattern."
            )
        field = str(save_rule.get("field", ""))
        pattern = str(save_rule.get("pattern", ""))
        field, cleaned, validated_category, priority = _validate_rule(
            field, pattern, category_id, 0
        )
        saved_rule = UserCategoryRule(
            owner_id=owner.id,
            field=field,
            pattern=cleaned,
            category_id=validated_category,
            priority=priority,
            created_at=utcnow(),
        )
        db.add(saved_rule)
        db.flush()
        log_audit(
            db,
            owner.id,
            "category_rule.created",
            "user_category_rule",
            saved_rule.id,
            {"field": field, "category_id": validated_category, "priority": priority},
        )
        txn.category_rule = f"U-{saved_rule.id}"
    else:
        txn.category_rule = "USER-OVERRIDE"
    txn.category_id = category_id
    txn.category_source = "user"
    txn.updated_at = utcnow()
    log_audit(
        db,
        owner.id,
        "transaction.category_overridden",
        "transaction",
        txn.id,
        {
            "old_category_id": old_category,
            "new_category_id": category_id,
            "rule_id": saved_rule.id if saved_rule else None,
        },
    )
    db.commit()
    db.refresh(txn)
    return txn, saved_rule


def list_transactions(db: Session, owner: Owner) -> list[Transaction]:
    return (
        db.query(Transaction)
        .filter(Transaction.owner_id == owner.id)
        .order_by(
            Transaction.txn_date.desc(),
            Transaction.created_at.desc(),
            Transaction.id.desc(),
        )
        .all()
    )


def category_summary(db: Session, owner: Owner) -> dict:
    rows = (
        db.query(Transaction.category_id)
        .filter(Transaction.owner_id == owner.id, Transaction.category_id.is_not(None))
        .all()
    )
    counts: dict[str, int] = {}
    for (category_id,) in rows:
        counts[category_id] = counts.get(category_id, 0) + 1
    return {"counts": dict(sorted(counts.items()))}
