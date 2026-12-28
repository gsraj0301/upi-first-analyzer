"""Reconciliation run creation, persistence, serialization, and decisions."""

from __future__ import annotations

import re
from datetime import datetime

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.analysis.engine import reconcile
from app.analysis.models import AnalysisConfig, AnalysisTxn, UserRule
from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import iso_utc, utcnow
from app.models.entities import (
    Document,
    Evidence,
    FeeFinding,
    GroupMember,
    ImportRow,
    MatchGroup,
    Owner,
    ReconciliationRun,
    SubscriptionFinding,
    Transaction,
    UserCategoryRule,
)
from app.services import documents as doc_service
from app.services.audit import log_audit

JOB_TYPES = ("exact", "fee_adjusted", "batch", "refund", "likely", "open")
JOB_STATUSES = ("auto", "suggested", "accepted", "rejected")


def _last4(value: str | None) -> str | None:
    if not value:
        return None
    digits = re.sub(r"\D", "", value)
    return digits[-4:] if len(digits) >= 4 else None


def _owned_document(db: Session, owner: Owner, document_id: str) -> Document:
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == owner.id)
        .first()
    )
    if document is None:
        raise AppError(404, "not_found", "Document not found.")
    return document


def _analysis_txns(db: Session, document: Document) -> list[AnalysisTxn]:
    rows = (
        db.query(Transaction, ImportRow)
        .join(ImportRow, Transaction.import_row_id == ImportRow.id)
        .filter(
            Transaction.document_id == document.id,
            Transaction.owner_id == document.owner_id,
            ImportRow.status != "skipped",
        )
        .order_by(ImportRow.row_index.asc())
        .all()
    )
    result: list[AnalysisTxn] = []
    for txn, import_row in rows:
        if txn.txn_date is None or txn.direction is None or txn.amount_paise is None:
            raise AppError(
                422,
                "run_incomplete",
                f"Row {import_row.row_index + 1} in {document.kind.replace('_', ' ')} "
                "is missing a date, direction, or amount. Fix it before reconciling.",
                {"document_id": document.id, "row_index": import_row.row_index},
            )
        result.append(
            AnalysisTxn(
                id=txn.id,
                side=txn.source_side,
                txn_date=txn.txn_date,
                direction=txn.direction,
                amount_paise=txn.amount_paise,
                narration_raw=txn.narration_raw,
                channel=txn.channel,
                ref_id=txn.ref_id,
                ref_quality=txn.ref_quality,
                vpa=txn.vpa,
                counterparty=txn.counterparty,
                remarks=txn.remarks,
                linked_account_hint=txn.linked_account_hint,
                app_status=txn.app_status,
                txn_type=txn.txn_type,
                is_fee=txn.is_fee,
                fee_type=txn.fee_type,
                fee_candidate_type=getattr(txn, "fee_candidate_type", None),
                category_id=txn.category_id,
                category_source=txn.category_source,
                category_rule=txn.category_rule,
            )
        )
    return result


def _user_rules(db: Session, owner: Owner) -> tuple[UserRule, ...]:
    rules = (
        db.query(UserCategoryRule)
        .filter(UserCategoryRule.owner_id == owner.id)
        .order_by(UserCategoryRule.priority.asc(), UserCategoryRule.created_at.asc())
        .all()
    )
    return tuple(
        UserRule(
            id=rule.id,
            field=rule.field,
            pattern=rule.pattern,
            category_id=rule.category_id,
            priority=rule.priority,
            created_at=rule.created_at.isoformat() if rule.created_at else "",
        )
        for rule in rules
    )


def _period_overlap_warning(bank: Document, upi: Document) -> list[str]:
    if not bank.period_start or not bank.period_end or not upi.period_start or not upi.period_end:
        return []
    if bank.period_end < upi.period_start or upi.period_end < bank.period_start:
        return [
            "period_no_overlap: the statement period of the bank file does not overlap "
            "the UPI report period; matches may be limited."
        ]
    return []


def create_run(
    db: Session,
    owner: Owner,
    settings: Settings,
    *,
    bank_document_id: str,
    upi_document_id: str,
    window_days: int | None = None,
) -> ReconciliationRun:
    bank_doc = _owned_document(db, owner, bank_document_id)
    upi_doc = _owned_document(db, owner, upi_document_id)
    if bank_doc.kind != "bank_statement" or upi_doc.kind != "upi_report":
        raise AppError(
            422,
            "document_kind_mismatch",
            "Choose a bank statement and a UPI report for reconciliation.",
        )
    if bank_doc.status != "confirmed" or upi_doc.status != "confirmed":
        raise AppError(
            422,
            "document_not_confirmed",
            "Confirm both documents before starting reconciliation.",
        )
    effective_window = settings.match_window_days if window_days is None else window_days
    if effective_window < 0 or effective_window > 7:
        raise AppError(422, "invalid_window", "Window must be between 0 and 7 days.")

    bank_txns = _analysis_txns(db, bank_doc)
    upi_txns = _analysis_txns(db, upi_doc)
    if not bank_txns or not upi_txns:
        raise AppError(
            422,
            "run_incomplete",
            "Both documents need at least one usable transaction row.",
        )
    last4 = _last4(bank_doc.account_masked)
    bank_hint = f"bank:{bank_doc.provider}:{last4}" if last4 else None
    config = AnalysisConfig(
        window_days=effective_window,
        refund_window_days=settings.refund_window_days,
        fuzzy_threshold=settings.fuzzy_threshold,
        ruleset_version=settings.ruleset_version,
    )
    result = reconcile(
        bank_txns,
        upi_txns,
        config,
        user_rules=_user_rules(db, owner),
        bank_account_hint=bank_hint,
    )
    warnings = _period_overlap_warning(bank_doc, upi_doc)
    stats = dict(result.stats)
    stats["warnings"] = warnings
    stats["ruleset_version"] = config.ruleset_version
    stats["window_days"] = effective_window
    stats["refund_window_days"] = config.refund_window_days
    stats.setdefault("accepted_groups", 0)
    stats.setdefault("rejected_groups", 0)

    now: datetime = utcnow()
    run = ReconciliationRun(
        owner_id=owner.id,
        bank_document_id=bank_doc.id,
        upi_document_id=upi_doc.id,
        window_days=effective_window,
        refund_window_days=config.refund_window_days,
        ruleset_version=config.ruleset_version,
        stats_json=stats,
        created_at=now,
    )
    db.add(run)
    db.flush()

    for group in result.groups:
        group_row = MatchGroup(
            owner_id=owner.id,
            run_id=run.id,
            type=group.type,
            rule_id=group.rule_id,
            rule_version=group.rule_version,
            status=group.status,
            reason_code=group.reason_code,
            score=group.score,
            explanation=group.explanation,
            calc_json=dict(group.calc),
            sort_order=group.sort_order,
            created_at=now,
        )
        db.add(group_row)
        db.flush()
        for member in group.members:
            db.add(
                GroupMember(
                    owner_id=owner.id,
                    group_id=group_row.id,
                    transaction_id=member.transaction_id,
                    side=member.side,
                    role=member.role,
                )
            )
        for evidence in group.evidence:
            db.add(
                Evidence(
                    owner_id=owner.id,
                    group_id=group_row.id,
                    transaction_id=evidence.transaction_id,
                    side=evidence.side,
                    quote=evidence.quote,
                    rule_explanation=evidence.rule_explanation,
                    calculation_json=dict(evidence.calculation),
                )
            )

    for finding in result.fee_findings:
        db.add(
            FeeFinding(
                owner_id=owner.id,
                run_id=run.id,
                transaction_id=finding.transaction_id,
                fee_type=finding.fee_type,
                rule_id=finding.rule_id,
                detected_amount_paise=finding.detected_amount_paise,
                expected_gst_paise=finding.expected_gst_paise,
                linked_transaction_id=finding.linked_transaction_id,
                status=finding.status,
                explanation=finding.explanation,
                sort_order=finding.sort_order,
                created_at=now,
            )
        )

    for finding in result.subscription_findings:
        db.add(
            SubscriptionFinding(
                owner_id=owner.id,
                run_id=run.id,
                transaction_id=finding.transaction_id,
                subscription_type=finding.subscription_type,
                rule_id=finding.rule_id,
                matched_pattern=finding.matched_pattern,
                occurrence_count=finding.occurrence_count,
                first_date=finding.first_date,
                last_date=finding.last_date,
                avg_gap_days=finding.avg_gap_days,
                avg_amount_paise=finding.avg_amount_paise,
                total_paise=finding.total_paise,
                monthly_paise=finding.monthly_paise,
                annual_paise=finding.annual_paise,
                member_transaction_ids=list(finding.member_transaction_ids),
                status=finding.status,
                explanation=finding.explanation,
                sort_order=finding.sort_order,
                created_at=now,
            )
        )

    txn_rows = {
        txn.id: txn
        for txn in db.query(Transaction)
        .filter(Transaction.id.in_([item.id for item in bank_txns + upi_txns]))
        .all()
    }
    for txn_id, assignment in result.categories.items():
        txn_row = txn_rows.get(txn_id)
        if txn_row is None:
            continue
        txn_row.category_id = assignment.category_id
        txn_row.category_source = assignment.category_source
        txn_row.category_rule = assignment.category_rule
        txn_row.updated_at = now
    for finding in result.fee_findings:
        fee_txn = txn_rows.get(finding.transaction_id)
        if fee_txn is not None:
            fee_txn.is_fee = True
            fee_txn.fee_type = finding.fee_type
            fee_txn.updated_at = now
        if finding.linked_transaction_id:
            gst_txn = txn_rows.get(finding.linked_transaction_id)
            if gst_txn is not None:
                gst_txn.is_fee = True
                gst_txn.fee_type = "gst_on_fee"
                gst_txn.updated_at = now

    log_audit(
        db,
        owner.id,
        "reconciliation.created",
        "reconciliation_run",
        run.id,
        {
            "bank_document_id": bank_doc.id,
            "upi_document_id": upi_doc.id,
            "window_days": effective_window,
            "group_count": stats.get("group_count", 0),
            "open_count": stats.get("open_count", 0),
            "fee_finding_count": stats.get("fee_finding_count", 0),
            "subscription_finding_count": stats.get("subscription_finding_count", 0),
            "ruleset_version": config.ruleset_version,
        },
    )
    db.commit()
    db.refresh(run)
    return run


def serialize_run_summary(run: ReconciliationRun) -> dict:
    return {
        "id": run.id,
        "bank_document_id": run.bank_document_id,
        "upi_document_id": run.upi_document_id,
        "window_days": run.window_days,
        "refund_window_days": run.refund_window_days,
        "ruleset_version": run.ruleset_version,
        "stats": run.stats_json or {},
        "created_at": iso_utc(run.created_at),
    }


def serialize_fee_finding(finding: FeeFinding) -> dict:
    return {
        "id": finding.id,
        "run_id": finding.run_id,
        "transaction_id": finding.transaction_id,
        "fee_type": finding.fee_type,
        "rule_id": finding.rule_id,
        "detected_amount_paise": finding.detected_amount_paise,
        "expected_gst_paise": finding.expected_gst_paise,
        "linked_transaction_id": finding.linked_transaction_id,
        "status": finding.status,
        "explanation": finding.explanation,
        "created_at": iso_utc(finding.created_at),
    }


def serialize_subscription_finding(finding: SubscriptionFinding) -> dict:
    return {
        "id": finding.id,
        "run_id": finding.run_id,
        "transaction_id": finding.transaction_id,
        "subscription_type": finding.subscription_type,
        "rule_id": finding.rule_id,
        "matched_pattern": finding.matched_pattern,
        "occurrence_count": finding.occurrence_count,
        "first_date": finding.first_date.isoformat() if finding.first_date else None,
        "last_date": finding.last_date.isoformat() if finding.last_date else None,
        "avg_gap_days": finding.avg_gap_days,
        "avg_amount_paise": finding.avg_amount_paise,
        "total_paise": finding.total_paise,
        "monthly_paise": finding.monthly_paise,
        "annual_paise": finding.annual_paise,
        "member_transaction_ids": finding.member_transaction_ids,
        "status": finding.status,
        "explanation": finding.explanation,
        "created_at": iso_utc(finding.created_at),
    }


def get_owned_run(db: Session, owner: Owner, run_id: str) -> ReconciliationRun:
    run = (
        db.query(ReconciliationRun)
        .filter(ReconciliationRun.id == run_id, ReconciliationRun.owner_id == owner.id)
        .first()
    )
    if run is None:
        raise AppError(404, "not_found", "Reconciliation run not found.")
    return run


def list_runs(db: Session, owner: Owner) -> list[ReconciliationRun]:
    return (
        db.query(ReconciliationRun)
        .filter(ReconciliationRun.owner_id == owner.id)
        .order_by(ReconciliationRun.created_at.desc(), ReconciliationRun.id.desc())
        .all()
    )


def serialize_run_detail(db: Session, run: ReconciliationRun) -> dict:
    count = (
        db.query(func.count(MatchGroup.id))
        .filter(MatchGroup.run_id == run.id)
        .scalar()
        or 0
    )
    findings = (
        db.query(FeeFinding)
        .filter(FeeFinding.run_id == run.id)
        .order_by(FeeFinding.sort_order.asc(), FeeFinding.id.asc())
        .all()
    )
    subscription_findings = (
        db.query(SubscriptionFinding)
        .filter(SubscriptionFinding.run_id == run.id)
        .order_by(SubscriptionFinding.sort_order.asc(), SubscriptionFinding.id.asc())
        .all()
    )
    group_counts = (
        db.query(MatchGroup.type, func.count(MatchGroup.id))
        .filter(MatchGroup.run_id == run.id)
        .group_by(MatchGroup.type)
        .all()
    )
    payload = serialize_run_summary(run)
    payload.update(
        {
            "group_count": int(count),
            "group_counts": {str(kind): int(value) for kind, value in group_counts},
            "fee_findings": [serialize_fee_finding(item) for item in findings],
            "subscription_findings": [
                serialize_subscription_finding(item) for item in subscription_findings
            ],
        }
    )
    return payload


def serialize_group(db: Session, group: MatchGroup) -> dict:
    members = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group.id)
        .order_by(GroupMember.side.asc(), GroupMember.id.asc())
        .all()
    )
    txn_ids = [member.transaction_id for member in members]
    txns = {
        txn.id: txn
        for txn in db.query(Transaction).filter(Transaction.id.in_(txn_ids)).all()
    } if txn_ids else {}
    member_payloads = []
    for member in members:
        txn = txns.get(member.transaction_id)
        member_payloads.append(
            {
                "transaction_id": member.transaction_id,
                "side": member.side,
                "role": member.role,
                "txn": doc_service.serialize_txn(txn) if txn is not None else None,
            }
        )
    evidences = (
        db.query(Evidence)
        .filter(Evidence.group_id == group.id)
        .order_by(Evidence.side.asc(), Evidence.id.asc())
        .all()
    )
    return {
        "id": group.id,
        "run_id": group.run_id,
        "type": group.type,
        "rule_id": group.rule_id,
        "rule_version": group.rule_version,
        "status": group.status,
        "reason_code": group.reason_code,
        "score": group.score,
        "explanation": group.explanation,
        "calc": group.calc_json or {},
        "sort_order": group.sort_order,
        "created_at": iso_utc(group.created_at),
        "decided_at": iso_utc(group.decided_at),
        "members": member_payloads,
        "evidence": [
            {
                "id": evidence.id,
                "transaction_id": evidence.transaction_id,
                "side": evidence.side,
                "quote": evidence.quote,
                "rule_explanation": evidence.rule_explanation,
                "calculation": evidence.calculation_json or {},
            }
            for evidence in evidences
        ],
    }


def list_groups(
    db: Session,
    owner: Owner,
    run_id: str,
    *,
    type_filter: str | None = None,
    status_filter: str | None = None,
    reason_filter: str | None = None,
) -> list[dict]:
    run = get_owned_run(db, owner, run_id)
    if type_filter and type_filter not in JOB_TYPES:
        raise AppError(422, "invalid_filter", "Unknown group type filter.")
    if status_filter and status_filter not in JOB_STATUSES:
        raise AppError(422, "invalid_filter", "Unknown group status filter.")
    query = db.query(MatchGroup).filter(MatchGroup.run_id == run.id)
    if type_filter:
        query = query.filter(MatchGroup.type == type_filter)
    if status_filter:
        query = query.filter(MatchGroup.status == status_filter)
    if reason_filter:
        query = query.filter(MatchGroup.reason_code == reason_filter)
    groups = query.order_by(MatchGroup.sort_order.asc(), MatchGroup.id.asc()).all()
    return [serialize_group(db, group) for group in groups]


def _recompute_run_stats(db: Session, run: ReconciliationRun) -> None:
    groups = db.query(MatchGroup).filter(MatchGroup.run_id == run.id).all()
    stats = dict(run.stats_json or {})
    type_counts = {key: 0 for key in JOB_TYPES}
    open_by_reason: dict[str, int] = {}
    auto_groups = 0
    suggested_groups = 0
    accepted_groups = 0
    rejected_groups = 0
    for group in groups:
        type_counts[group.type] = type_counts.get(group.type, 0) + 1
        if group.type == "open":
            reason = group.reason_code or "O99"
            open_by_reason[reason] = open_by_reason.get(reason, 0) + 1
            continue
        if group.status == "auto":
            auto_groups += 1
        elif group.status == "suggested":
            suggested_groups += 1
        elif group.status == "accepted":
            accepted_groups += 1
        elif group.status == "rejected":
            rejected_groups += 1
    stats.update(
        {
            "group_count": len(groups),
            "group_types": type_counts,
            "open_count": type_counts.get("open", 0),
            "open_by_reason": dict(sorted(open_by_reason.items())),
            "auto_groups": auto_groups,
            "suggested_groups": suggested_groups,
            "accepted_groups": accepted_groups,
            "rejected_groups": rejected_groups,
        }
    )
    run.stats_json = stats


def _open_reason_for_rejected(txn: Transaction) -> str:
    if txn.source_side == "upi":
        return "O09"
    if txn.channel != "UPI":
        return "O05"
    return "O10"


def decide_group(
    db: Session, owner: Owner, group_id: str, decision: str
) -> MatchGroup:
    if decision not in {"accept", "reject"}:
        raise AppError(422, "invalid_decision", "Decision must be accept or reject.")
    group = (
        db.query(MatchGroup)
        .filter(MatchGroup.id == group_id, MatchGroup.owner_id == owner.id)
        .first()
    )
    if group is None:
        raise AppError(404, "not_found", "Match group not found.")
    if group.status != "suggested":
        raise AppError(
            409,
            "invalid_group_state",
            "Only suggested groups can be accepted or rejected.",
            {"status": group.status},
        )
    run = (
        db.query(ReconciliationRun)
        .filter(ReconciliationRun.id == group.run_id, ReconciliationRun.owner_id == owner.id)
        .first()
    )
    if run is None:
        raise AppError(404, "not_found", "Reconciliation run not found.")
    now = utcnow()
    group.status = "accepted" if decision == "accept" else "rejected"
    group.decided_at = now
    if decision == "reject":
        members = (
            db.query(GroupMember)
            .filter(GroupMember.group_id == group.id)
            .order_by(GroupMember.side.asc(), GroupMember.id.asc())
            .all()
        )
        max_sort = (
            db.query(func.max(MatchGroup.sort_order))
            .filter(MatchGroup.run_id == run.id)
            .scalar()
            or 0
        )
        for index, member in enumerate(members, start=1):
            txn = (
                db.query(Transaction)
                .filter(
                    Transaction.id == member.transaction_id,
                    Transaction.owner_id == owner.id,
                )
                .first()
            )
            if txn is None:
                continue
            reason = _open_reason_for_rejected(txn)
            explanation = (
                f"Previously suggested group {group.rule_id} was rejected by the user; "
                f"transaction {txn.id} is open for review ({reason})."
            )
            calc = {
                "rejected_group_id": group.id,
                "transaction_id": txn.id,
                "side": txn.source_side,
            }
            open_group = MatchGroup(
                owner_id=owner.id,
                run_id=run.id,
                type="open",
                rule_id=reason,
                rule_version=run.ruleset_version,
                status="auto",
                reason_code=reason,
                score=None,
                explanation=explanation,
                calc_json=calc,
                sort_order=int(max_sort) + index,
                created_at=now,
            )
            db.add(open_group)
            db.flush()
            db.add(
                GroupMember(
                    owner_id=owner.id,
                    group_id=open_group.id,
                    transaction_id=txn.id,
                    side=txn.source_side,
                    role="primary",
                )
            )
            db.add(
                Evidence(
                    owner_id=owner.id,
                    group_id=open_group.id,
                    transaction_id=txn.id,
                    side=txn.source_side,
                    quote=txn.narration_raw,
                    rule_explanation=explanation,
                    calculation_json=calc,
                )
            )
    _recompute_run_stats(db, run)
    log_audit(
        db,
        owner.id,
        f"group.{group.status}",
        "match_group",
        group.id,
        {
            "run_id": group.run_id,
            "type": group.type,
            "rule_id": group.rule_id,
            "status": group.status,
        },
    )
    db.commit()
    db.refresh(group)
    return group
