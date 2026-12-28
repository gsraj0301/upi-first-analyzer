"""Pure Phase 3a reconciliation orchestration."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import replace

from app.analysis.categories import CATEGORY_ORDER, assign_categories
from app.analysis.fees import detect_fees
from app.analysis.matching.passes import (
    MatchState,
    match_m1,
    match_m2,
    match_m3,
    match_m4,
    match_m5,
)
from app.analysis.models import (
    AnalysisConfig,
    AnalysisTxn,
    CategoryAssignment,
    GroupDraft,
    ReconciliationResult,
    UserRule,
)
from app.analysis.open_items import (
    classify_remaining,
    make_open_group,
    prepartition_reason,
)
from app.analysis.open_pairs import annotate_open_pairs
from app.analysis.subscriptions import detect_subscriptions


def _open_reason_group(
    txn: AnalysisTxn,
    reason: str,
    explanation: str,
    calc: dict[str, object],
    config: AnalysisConfig,
    sort_order: int,
) -> GroupDraft:
    return make_open_group(txn, reason, config.ruleset_version, explanation, calc, sort_order)


def reconcile(
    bank_txns: list[AnalysisTxn],
    upi_txns: list[AnalysisTxn],
    config: AnalysisConfig | None = None,
    user_rules: tuple[UserRule, ...] = (),
    bank_account_hint: str | None = None,
) -> ReconciliationResult:
    config = config or AnalysisConfig()
    bank_sorted = sorted(bank_txns, key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id))
    upi_sorted = sorted(upi_txns, key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id))

    fee_detection = detect_fees(bank_sorted)
    fee_txns = set(fee_detection.fee_flags)
    eligible_bank = [txn for txn in bank_sorted if txn.id not in fee_txns]

    prepartition_groups: list[GroupDraft] = []
    eligible_upi: list[AnalysisTxn] = []
    for txn in upi_sorted:
        pre = prepartition_reason(txn, bank_account_hint=bank_account_hint)
        if pre is not None:
            reason, explanation, calc = pre
            prepartition_groups.append(
                _open_reason_group(txn, reason, explanation, calc, config, len(prepartition_groups))
            )
            continue
        eligible_upi.append(txn)

    state = MatchState(
        config=config,
        bank=eligible_bank,
        upi=eligible_upi,
        all_bank={txn.id: txn for txn in bank_sorted},
        next_sort=len(prepartition_groups),
    )
    state.groups.extend(prepartition_groups)

    match_m1(state)
    match_m2(state, fee_detection.components)
    match_m4(state, require_original=True)
    match_m5(state)
    match_m4(state, require_original=False)
    match_m3(state, fee_detection.components)

    remaining_bank = state.available_bank()
    remaining_upi = state.available_upi()
    pair_info = annotate_open_pairs(remaining_bank, remaining_upi, config)

    for txn in sorted(
        remaining_bank + remaining_upi, key=lambda item: (item.side, item.txn_date, item.id)
    ):
        if txn.id in state.consumed:
            continue
        classified = classify_remaining(
            txn,
            is_fee=txn.id in fee_txns,
            ambiguous_ids=sorted(state.ambiguity.get(txn.id, set())) or None,
            pair_info=pair_info.get(txn.id),
            window_days=config.window_days,
        )
        if classified is None:
            continue
        reason, explanation, calc = classified
        state.groups.append(
            _open_reason_group(txn, reason, explanation, calc, config, state.next_sort)
        )
        state.next_sort += 1

    findings = tuple(
        replace(finding, sort_order=index)
        for index, finding in enumerate(fee_detection.findings)
    )
    assignments = assign_categories(bank_sorted + upi_sorted, fee_detection.fee_flags, user_rules)
    subscription_detection = detect_subscriptions(upi_sorted)

    stats = _build_stats(
        state.groups,
        findings,
        subscription_detection.findings,
        assignments,
        bank_sorted + upi_sorted,
    )
    return ReconciliationResult(
        groups=tuple(state.groups),
        fee_findings=findings,
        subscription_findings=subscription_detection.findings,
        categories=assignments,
        stats=stats,
    )


def _build_stats(
    groups: list[GroupDraft],
    findings: tuple[object, ...],
    subscription_findings: tuple[object, ...],
    assignments: Mapping[str, CategoryAssignment],
    txns: list[AnalysisTxn],
) -> dict[str, object]:
    type_counts: dict[str, int] = {
        key: 0 for key in ("exact", "fee_adjusted", "refund", "likely", "batch", "open")
    }
    open_by_reason: dict[str, int] = {}
    auto_groups = 0
    suggested_groups = 0
    for group in groups:
        type_counts[group.type] = type_counts.get(group.type, 0) + 1
        if group.type == "open":
            reason = group.reason_code or "O99"
            open_by_reason[reason] = open_by_reason.get(reason, 0) + 1
        else:
            if group.status == "auto":
                auto_groups += 1
            elif group.status == "suggested":
                suggested_groups += 1
    category_totals: dict[str, dict[str, int]] = {}
    for txn in txns:
        category_id = assignments[txn.id].category_id
        if category_id not in CATEGORY_ORDER:
            category_id = "other"
        bucket = category_totals.setdefault(
            category_id, {"count": 0, "debit_paise": 0, "credit_paise": 0}
        )
        bucket["count"] += 1
        if txn.direction == "debit":
            bucket["debit_paise"] += txn.amount_paise
        else:
            bucket["credit_paise"] += txn.amount_paise
    for bucket in category_totals.values():
        bucket["net_paise"] = bucket["credit_paise"] - bucket["debit_paise"]
    return {
        "group_count": len(groups),
        "group_types": type_counts,
        "auto_groups": auto_groups,
        "suggested_groups": suggested_groups,
        "open_count": type_counts.get("open", 0),
        "open_by_reason": dict(sorted(open_by_reason.items())),
        "fee_finding_count": len(findings),
        "subscription_finding_count": len(subscription_findings),
        "subscription_monthly_paise": sum(
            getattr(f, "monthly_paise", 0) for f in subscription_findings
        ),
        "subscription_annual_paise": sum(
            getattr(f, "annual_paise", 0) for f in subscription_findings
        ),
        "category_totals": dict(sorted(category_totals.items())),
    }
