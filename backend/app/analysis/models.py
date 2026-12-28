"""Immutable domain models for the pure analysis engine (Phase 3a)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class AnalysisConfig:
    window_days: int = 2
    refund_window_days: int = 14
    fuzzy_threshold: int = 85
    ruleset_version: str = "1.0"
    max_group_members: int = 12


@dataclass(frozen=True)
class UserRule:
    id: str
    field: str
    pattern: str
    category_id: str
    priority: int = 0
    created_at: str = ""


@dataclass(frozen=True)
class AnalysisTxn:
    id: str
    side: str
    txn_date: date
    direction: str
    amount_paise: int
    narration_raw: str
    channel: str = "OTHER"
    ref_id: str | None = None
    ref_quality: str = "none"
    vpa: str | None = None
    counterparty: str | None = None
    remarks: str | None = None
    linked_account_hint: str | None = None
    app_status: str | None = None
    txn_type: str = "other"
    is_fee: bool = False
    fee_type: str | None = None
    fee_candidate_type: str | None = None
    category_id: str | None = None
    category_source: str | None = None
    category_rule: str | None = None


@dataclass(frozen=True)
class MemberDraft:
    transaction_id: str
    side: str
    role: str = "primary"


@dataclass(frozen=True)
class EvidenceDraft:
    transaction_id: str | None
    side: str
    quote: str
    rule_explanation: str
    calculation: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class GroupDraft:
    type: str
    rule_id: str
    rule_version: str
    status: str
    reason_code: str | None
    score: int | None
    explanation: str
    calc: dict[str, object]
    members: tuple[MemberDraft, ...]
    evidence: tuple[EvidenceDraft, ...]
    sort_order: int = 0


@dataclass(frozen=True)
class FeeFindingDraft:
    transaction_id: str
    fee_type: str
    rule_id: str
    detected_amount_paise: int
    expected_gst_paise: int | None
    linked_transaction_id: str | None
    status: str
    explanation: str
    sort_order: int = 0


@dataclass(frozen=True)
class FeeComponent:
    fee_txn_id: str
    fee_paise: int
    gst_paise: int | None
    gst_txn_id: str | None
    rule_id: str
    fee_type: str
    status: str
    explanation: str

    def total_paise(self) -> int:
        return self.fee_paise + (self.gst_paise or 0)


@dataclass(frozen=True)
class CategoryAssignment:
    category_id: str
    category_source: str
    category_rule: str | None


@dataclass(frozen=True)
class SubscriptionComponent:
    subscription_type: str
    rule_id: str
    representative_transaction_id: str
    occurrence_count: int
    monthly_paise: int
    annual_paise: int
    member_transaction_ids: tuple[str, ...]
    explanation: str


@dataclass(frozen=True)
class SubscriptionFindingDraft:
    transaction_id: str
    subscription_type: str
    rule_id: str
    matched_pattern: str | None
    occurrence_count: int
    first_date: object
    last_date: object
    avg_gap_days: int
    avg_amount_paise: int
    total_paise: int
    monthly_paise: int
    annual_paise: int
    member_transaction_ids: tuple[str, ...]
    status: str
    explanation: str
    sort_order: int = 0


@dataclass(frozen=True)
class ReconciliationResult:
    groups: tuple[GroupDraft, ...]
    fee_findings: tuple[FeeFindingDraft, ...]
    subscription_findings: tuple[SubscriptionFindingDraft, ...]
    categories: dict[str, CategoryAssignment]
    stats: dict[str, object]
