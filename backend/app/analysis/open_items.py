"""Open-item classification rules O01-O10 and O99."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from app.analysis.formatting import day_gap, format_paise
from app.analysis.models import (
    AnalysisTxn,
    EvidenceDraft,
    GroupDraft,
    MemberDraft,
)

REASON_LABELS: dict[str, str] = {
    "O01": "Failed UPI payment",
    "O02": "Pending UPI payment",
    "O03": "Unlinked payment (different account)",
    "O04": "Duplicate/overlap",
    "O05": "Non-UPI bank transaction",
    "O06": "Reference matched but amount differs",
    "O07": "Likely match outside date window",
    "O08": "Ambiguous candidates",
    "O09": "UPI-only transaction",
    "O10": "Bank UPI transaction with no matching UPI row",
    "O99": "Unexplained remainder",
}


@dataclass(frozen=True)
class PairOpenInfo:
    reason: str
    other_id: str
    other_side: str
    other_amount_paise: int
    other_date: date
    explanation: str


def make_open_group(
    txn: AnalysisTxn,
    reason: str,
    rule_version: str,
    explanation: str,
    calc: dict[str, object],
    sort_order: int,
) -> GroupDraft:
    return GroupDraft(
        type="open",
        rule_id=reason,
        rule_version=rule_version,
        status="auto",
        reason_code=reason,
        score=None,
        explanation=explanation,
        calc=calc,
        members=(MemberDraft(txn.id, txn.side, "primary"),),
        evidence=(
            EvidenceDraft(
                transaction_id=txn.id,
                side=txn.side,
                quote=txn.narration_raw,
                rule_explanation=explanation,
                calculation=calc,
            ),
        ),
        sort_order=sort_order,
    )


def prepartition_reason(
    txn: AnalysisTxn,
    *,
    bank_account_hint: str | None,
) -> tuple[str, str, dict[str, object]] | None:
    if txn.app_status == "failed":
        explanation = (
            "O01 failed UPI payment: app status is failed for "
            f"{format_paise(txn.amount_paise)}."
        )
        return "O01", explanation, {"app_status": "failed"}
    if txn.app_status == "pending":
        explanation = (
            f"O02 pending UPI payment: app status is pending for {format_paise(txn.amount_paise)}."
        )
        return "O02", explanation, {"app_status": "pending"}
    if txn.linked_account_hint and bank_account_hint:
        if txn.linked_account_hint.strip().lower() != bank_account_hint.strip().lower():
            explanation = (
                f"O03 other linked account: this UPI row was paid via "
                f"{txn.linked_account_hint!r}, not the reconciled bank account "
                f"{bank_account_hint!r}."
            )
            return (
                "O03",
                explanation,
                {
                    "linked_account_hint": txn.linked_account_hint,
                    "bank_account_hint": bank_account_hint,
                },
            )
    return None


def pair_open_info(
    txn: AnalysisTxn,
    other: AnalysisTxn,
    reason: str,
    window_days: int,
) -> PairOpenInfo:
    gap = day_gap(txn.txn_date, other.txn_date)
    if reason == "O06":
        explanation = (
            f"O06 reference matches {other.side} row {other.id} but amount differs "
            f"({format_paise(txn.amount_paise)} vs {format_paise(other.amount_paise)}); "
            f"dates are {gap} day(s) apart."
        )
    else:
        explanation = (
            f"O07 possible late match with {other.side} row {other.id}: same amount "
            f"{format_paise(txn.amount_paise)} and a supporting signal, but dates are "
            f"{gap} day(s) apart (window is {window_days} day(s))."
        )
    return PairOpenInfo(
        reason=reason,
        other_id=other.id,
        other_side=other.side,
        other_amount_paise=other.amount_paise,
        other_date=other.txn_date,
        explanation=explanation,
    )


def classify_remaining(
    txn: AnalysisTxn,
    *,
    is_fee: bool,
    ambiguous_ids: list[str] | None,
    pair_info: PairOpenInfo | None,
    window_days: int,
) -> tuple[str, str, dict[str, object]] | None:
    if is_fee:
        return None
    if ambiguous_ids:
        ids = sorted(ambiguous_ids)
        explanation = (
            f"O08 ambiguous candidates: {format_paise(txn.amount_paise)} {txn.side} row "
            f"has {len(ids)} equally valid candidate(s): {', '.join(ids)}."
        )
        return "O08", explanation, {"ambiguous_candidate_ids": ids}
    if pair_info is not None:
        info = pair_info
        calc: dict[str, object] = {
            "other_transaction_id": info.other_id,
            "other_side": info.other_side,
            "other_amount_paise": info.other_amount_paise,
            "other_date": str(info.other_date),
            "amount_difference_paise": txn.amount_paise - info.other_amount_paise,
            "day_gap": day_gap(txn.txn_date, info.other_date),
            "window_days": window_days,
        }
        return info.reason, info.explanation, calc
    if txn.side == "upi":
        explanation = (
            f"O09 UPI-only transaction: {txn.direction} {format_paise(txn.amount_paise)} "
            "has no matching bank row after reconciliation."
        )
        return "O09", explanation, {"direction": txn.direction}
    if txn.channel != "UPI":
        explanation = (
            f"O05 non-UPI bank transaction: channel {txn.channel} is outside UPI "
            "reconciliation scope."
        )
        return "O05", explanation, {"channel": txn.channel}
    explanation = (
        f"O10 unmatched bank UPI transaction: {txn.direction} {format_paise(txn.amount_paise)} "
        "has no matching UPI row after reconciliation."
    )
    return "O10", explanation, {"direction": txn.direction}
