"""Deterministic reconciliation passes M1-M5.

All functions mutate a MatchState; ordering is driven only by transaction fields so
repeated runs over identical input produce identical order, scores and explanations.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from itertools import combinations

from app.analysis.formatting import day_gap, format_paise
from app.analysis.matching.helpers import (
    direction_compatible,
    effective_direction,
    full_ref_equal,
    m5_score,
    party_similarity,
    ref_support,
    vpa_agrees,
)
from app.analysis.models import (
    AnalysisConfig,
    AnalysisTxn,
    EvidenceDraft,
    FeeComponent,
    GroupDraft,
    MemberDraft,
)

SETTLEMENT_TOKENS = frozenset(
    {
        "SETTLEMENT",
        "PAYOUT",
        "SETTLE",
        "AGGREGATOR",
        "PAYMENT",
        "GATEWAY",
        "RZP",
        "RAZORPAY",
        "PAYU",
        "CASHFREE",
        "BILLDESK",
        "INSTAMOJO",
        "PG",
        "PSP",
    }
)
SETTLEMENT_PHRASES = (
    "PAYMENT GATEWAY",
    "SETTLEMENT PAYOUT",
    "SETTLEMENT CREDIT",
    "MERCHANT SETTLEMENT",
)


@dataclass
class MatchState:
    config: AnalysisConfig
    bank: list[AnalysisTxn]
    upi: list[AnalysisTxn]
    all_bank: dict[str, AnalysisTxn]
    consumed: set[str] = field(default_factory=set)
    groups: list[GroupDraft] = field(default_factory=list)
    ambiguity: dict[str, set[str]] = field(default_factory=dict)
    next_sort: int = 0

    def available_bank(self) -> list[AnalysisTxn]:
        return sorted(
            (
                txn
                for txn in self.bank
                if txn.id not in self.consumed and txn.side == "bank"
            ),
            key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id),
        )

    def available_upi(self) -> list[AnalysisTxn]:
        return sorted(
            (txn for txn in self.upi if txn.id not in self.consumed),
            key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id),
        )

    def add_group(
        self,
        *,
        group_type: str,
        rule_id: str,
        status: str,
        score: int | None,
        explanation: str,
        calc: dict[str, object],
        members: tuple[MemberDraft, ...],
        evidence: tuple[EvidenceDraft, ...],
    ) -> GroupDraft:
        group = GroupDraft(
            type=group_type,
            rule_id=rule_id,
            rule_version=self.config.ruleset_version,
            status=status,
            reason_code=None,
            score=score,
            explanation=explanation,
            calc=calc,
            members=members,
            evidence=evidence,
            sort_order=self.next_sort,
        )
        self.next_sort += 1
        self.groups.append(group)
        return group

    def mark_ambiguous(self, txn_id: str, candidate_ids: list[str] | set[str]) -> None:
        bucket = self.ambiguity.setdefault(txn_id, set())
        bucket.update(candidate_ids)


def _pair_evidence(
    bank: AnalysisTxn,
    upi: AnalysisTxn,
    rule_explanation: str,
    calculation: dict[str, object],
) -> tuple[EvidenceDraft, ...]:
    return (
        EvidenceDraft(
            transaction_id=bank.id,
            side="bank",
            quote=bank.narration_raw,
            rule_explanation=rule_explanation,
            calculation=calculation,
        ),
        EvidenceDraft(
            transaction_id=upi.id,
            side="upi",
            quote=upi.narration_raw,
            rule_explanation=rule_explanation,
            calculation=calculation,
        ),
    )


def _m1_relation(left: AnalysisTxn, right: AnalysisTxn, config: AnalysisConfig) -> bool:
    return (
        full_ref_equal(left, right)
        and left.amount_paise == right.amount_paise
        and direction_compatible(left, right)
        and day_gap(left.txn_date, right.txn_date) <= config.window_days
    )


def match_m1(state: MatchState) -> None:
    config = state.config
    for bank in state.available_bank():
        if bank.id in state.consumed or bank.ref_quality != "full":
            continue
        upi_available = [
            txn for txn in state.available_upi() if txn.txn_type != "refund"
        ]
        candidates = [upi for upi in upi_available if _m1_relation(bank, upi, config)]
        if not candidates:
            continue
        bank_available = [txn for txn in state.available_bank() if txn.ref_quality == "full"]
        bank_set: set[str] = {bank.id}
        for upi in candidates:
            for other_bank in bank_available:
                if _m1_relation(other_bank, upi, config):
                    bank_set.add(other_bank.id)
        upi_set = {txn.id for txn in candidates}
        for other_bank_id in bank_set:
            other_bank = state.all_bank[other_bank_id]
            for upi in upi_available:
                if _m1_relation(other_bank, upi, config):
                    upi_set.add(upi.id)
        banks = [state.all_bank[bank_id] for bank_id in sorted(bank_set)]
        upis = [txn for txn in state.available_upi() if txn.id in upi_set]
        banks.sort(key=lambda txn: (txn.txn_date, txn.id))
        upis.sort(key=lambda txn: (txn.txn_date, txn.id))
        pairs: list[tuple[AnalysisTxn, AnalysisTxn]] = []
        if len(banks) == len(upis) and all(
            _m1_relation(left, right, config) for left, right in zip(banks, upis, strict=True)
        ):
            pairs = list(zip(banks, upis, strict=True))
        elif len(banks) == 1 and len(upis) == 1:
            pairs = [(banks[0], upis[0])]
        if not pairs:
            for left in banks:
                state.mark_ambiguous(left.id, [right.id for right in upis])
            for right in upis:
                state.mark_ambiguous(right.id, [left.id for left in banks])
            continue
        for left, right in pairs:
            if left.id in state.consumed or right.id in state.consumed:
                continue
            ref = left.ref_id or ""
            explanation = (
                f"M1 exact UPI reference match: bank {left.id} and UPI {right.id} share "
                f"full reference {ref!r} and equal amount {format_paise(left.amount_paise)} "
                f"within ±{config.window_days} day(s)."
            )
            calc: dict[str, object] = {
                "reference": ref,
                "amount_paise": left.amount_paise,
                "day_gap": day_gap(left.txn_date, right.txn_date),
                "window_days": config.window_days,
            }
            state.add_group(
                group_type="exact",
                rule_id="M1",
                status="auto",
                score=100,
                explanation=explanation,
                calc=calc,
                members=(
                    MemberDraft(left.id, "bank", "primary"),
                    MemberDraft(right.id, "upi", "primary"),
                ),
                evidence=_pair_evidence(left, right, explanation, calc),
            )
            state.consumed.update((left.id, right.id))


def _m2_relation(
    bank: AnalysisTxn,
    upi: AnalysisTxn,
    component: FeeComponent,
    config: AnalysisConfig,
) -> bool:
    if effective_direction(bank) != "debit" or effective_direction(upi) != "debit":
        return False
    if upi.txn_type == "refund":
        return False
    if component.total_paise() <= 0:
        return False
    if upi.amount_paise - bank.amount_paise != component.total_paise():
        return False
    if day_gap(bank.txn_date, upi.txn_date) > config.window_days:
        return False
    if full_ref_equal(bank, upi):
        return True
    return party_similarity(bank, upi) >= config.fuzzy_threshold or vpa_agrees(bank, upi)


def match_m2(state: MatchState, fee_components: tuple[FeeComponent, ...]) -> None:
    config = state.config
    if not fee_components:
        return
    ordered_components = sorted(
        fee_components,
        key=lambda component: (component.fee_type, component.fee_txn_id, component.rule_id),
    )
    for bank in state.available_bank():
        if bank.id in state.consumed:
            continue
        upi_available = [
            txn
            for txn in state.available_upi()
            if txn.txn_type != "refund" and effective_direction(txn) == "debit"
        ]
        candidates: list[tuple[AnalysisTxn, FeeComponent]] = []
        for upi in upi_available:
            for component in ordered_components:
                if _m2_relation(bank, upi, component, config):
                    candidates.append((upi, component))
        if len(candidates) != 1:
            continue
        upi, component = candidates[0]
        reverse_banks = [
            other
            for other in state.available_bank()
            if effective_direction(other) == "debit"
            and _m2_relation(other, upi, component, config)
        ]
        if len(reverse_banks) != 1:
            continue
        full_match = full_ref_equal(bank, upi)
        status = "auto" if full_match else "suggested"
        score = 98 if full_match else min(92, max(85, m5_score(bank, upi, 0, config.window_days)))
        fee_txn = state.all_bank.get(component.fee_txn_id)
        explanation = (
            f"M2 fee-adjusted match: app amount {format_paise(upi.amount_paise)} − fee "
            f"{format_paise(component.fee_paise)} − GST {format_paise(component.gst_paise or 0)} "
            f"= bank amount {format_paise(bank.amount_paise)}. Fee rule "
            f"{component.rule_id} ({component.fee_type}), {status}."
        )
        calc: dict[str, object] = {
            "app_amount_paise": upi.amount_paise,
            "bank_amount_paise": bank.amount_paise,
            "fee_paise": component.fee_paise,
            "gst_paise": component.gst_paise or 0,
            "fee_rule_id": component.rule_id,
            "fee_type": component.fee_type,
            "fee_transaction_id": component.fee_txn_id,
            "gst_transaction_id": component.gst_txn_id,
            "reference": bank.ref_id,
            "full_ref_match": full_match,
            "day_gap": day_gap(bank.txn_date, upi.txn_date),
        }
        evidence = list(_pair_evidence(bank, upi, explanation, calc))
        if fee_txn is not None:
            evidence.append(
                EvidenceDraft(
                    transaction_id=fee_txn.id,
                    side="bank",
                    quote=fee_txn.narration_raw,
                    rule_explanation=component.explanation,
                    calculation={
                        "fee_paise": component.fee_paise,
                        "gst_paise": component.gst_paise,
                        "expected_total_paise": component.total_paise(),
                    },
                )
            )
        gst_txn = state.all_bank.get(component.gst_txn_id) if component.gst_txn_id else None
        if gst_txn is not None:
            evidence.append(
                EvidenceDraft(
                    transaction_id=gst_txn.id,
                    side="bank",
                    quote=gst_txn.narration_raw,
                    rule_explanation="F09 GST component linked by F10 pairing.",
                    calculation={"gst_paise": gst_txn.amount_paise},
                )
            )
        state.add_group(
            group_type="fee_adjusted",
            rule_id="M2",
            status=status,
            score=score,
            explanation=explanation,
            calc=calc,
            members=(
                MemberDraft(bank.id, "bank", "primary"),
                MemberDraft(upi.id, "upi", "primary"),
            ),
            evidence=tuple(evidence),
        )
        state.consumed.update((bank.id, upi.id))


def _group_bank_txn(state: MatchState, group: GroupDraft) -> AnalysisTxn | None:
    for member in group.members:
        if member.side == "bank" and member.transaction_id in state.all_bank:
            return state.all_bank[member.transaction_id]
    return None


def _find_original_group(
    state: MatchState,
    bank_refund: AnalysisTxn,
    upi_refund: AnalysisTxn,
) -> GroupDraft | None:
    for group in state.groups:
        if group.type in {"open", "refund", "batch"}:
            continue
        original_bank = _group_bank_txn(state, group)
        if original_bank is None or original_bank.direction != "debit":
            continue
        refund_gap = abs((original_bank.txn_date - bank_refund.txn_date).days)
        if refund_gap > state.config.refund_window_days:
            continue
        if original_bank.amount_paise < upi_refund.amount_paise:
            continue
        signature = (
            full_ref_equal(original_bank, bank_refund)
            or party_similarity(original_bank, bank_refund) >= state.config.fuzzy_threshold
            or party_similarity(original_bank, upi_refund) >= state.config.fuzzy_threshold
            or vpa_agrees(original_bank, upi_refund)
        )
        if signature:
            return group
    return None


def _m4_relation(
    bank: AnalysisTxn,
    upi: AnalysisTxn,
    config: AnalysisConfig,
) -> bool:
    if effective_direction(bank) != "credit":
        return False
    if effective_direction(upi) != "credit":
        return False
    if bank.amount_paise != upi.amount_paise:
        return False
    if day_gap(bank.txn_date, upi.txn_date) > config.refund_window_days:
        return False
    if full_ref_equal(bank, upi):
        return True
    return party_similarity(bank, upi) >= config.fuzzy_threshold or vpa_agrees(bank, upi)


def match_m4(state: MatchState, *, require_original: bool) -> None:
    config = state.config
    for bank in state.available_bank():
        if bank.id in state.consumed or effective_direction(bank) != "credit":
            continue
        upi_available = [
            txn
            for txn in state.available_upi()
            if effective_direction(txn) == "credit"
        ]
        candidates: list[tuple[AnalysisTxn, GroupDraft | None]] = []
        for upi in upi_available:
            if not _m4_relation(bank, upi, config):
                continue
            original = _find_original_group(state, bank, upi)
            if require_original and original is None:
                continue
            candidates.append((upi, original))
        if len(candidates) != 1:
            continue
        upi, original = candidates[0]
        reverse_banks = [
            other
            for other in state.available_bank()
            if effective_direction(other) == "credit"
            and _m4_relation(other, upi, config)
            and (not require_original or _find_original_group(state, other, upi) is not None)
        ]
        if len(reverse_banks) != 1:
            continue
        full_match = full_ref_equal(bank, upi)
        status = "auto" if full_match else "suggested"
        score = 98 if full_match else min(92, max(85, m5_score(bank, upi, 0, config.window_days)))
        original_note = (
            f" Linked to original debit group {original.rule_id}."
            if original is not None
            else " No original debit group was found in this run; refund formed without it."
        )
        explanation = (
            f"M4 refund/reversal match: bank credit {bank.id} and UPI credit {upi.id} "
            f"both equal {format_paise(bank.amount_paise)}.{original_note} {status}."
        )
        original_bank = _group_bank_txn(state, original) if original is not None else None
        calc: dict[str, object] = {
            "amount_paise": bank.amount_paise,
            "day_gap": day_gap(bank.txn_date, upi.txn_date),
            "refund_window_days": config.refund_window_days,
            "original_group_rule": original.rule_id if original else None,
            "original_bank_transaction_id": original_bank.id if original_bank else None,
            "full_ref_match": full_match,
        }
        state.add_group(
            group_type="refund",
            rule_id="M4",
            status=status,
            score=score,
            explanation=explanation,
            calc=calc,
            members=(
                MemberDraft(bank.id, "bank", "primary"),
                MemberDraft(upi.id, "upi", "primary"),
            ),
            evidence=_pair_evidence(bank, upi, explanation, calc),
        )
        state.consumed.update((bank.id, upi.id))


def _m5_strong(left: AnalysisTxn, right: AnalysisTxn, config: AnalysisConfig) -> bool:
    return (
        party_similarity(left, right) >= config.fuzzy_threshold
        or vpa_agrees(left, right)
    )


def _m5_relation(left: AnalysisTxn, right: AnalysisTxn, config: AnalysisConfig) -> bool:
    return (
        left.amount_paise == right.amount_paise
        and direction_compatible(left, right)
        and day_gap(left.txn_date, right.txn_date) <= config.window_days
        and _m5_strong(left, right, config)
    )


def match_m5(state: MatchState) -> None:
    config = state.config
    banks = [txn for txn in state.available_bank() if txn.id not in state.consumed]
    upis = [
        txn
        for txn in state.available_upi()
        if txn.txn_type != "refund" and txn.id not in state.consumed
    ]
    candidate_scores: dict[str, dict[str, int]] = {bank.id: {} for bank in banks}
    reverse: dict[str, set[str]] = {upi.id: set() for upi in upis}
    for bank in banks:
        for upi in upis:
            if not _m5_relation(bank, upi, config):
                continue
            score = m5_score(bank, upi, config.fuzzy_threshold, config.window_days)
            candidate_scores[bank.id][upi.id] = score
            reverse[upi.id].add(bank.id)

    for bank in banks:
        candidates = candidate_scores[bank.id]
        if not candidates:
            continue
        if len(candidates) == 1:
            upi_id = next(iter(candidates))
            if len(reverse[upi_id]) == 1:
                upi = next(txn for txn in upis if txn.id == upi_id)
                score = min(92, max(0, candidates[upi_id]))
                similarity = party_similarity(bank, upi)
                support = ref_support(bank, upi)
                vpa = vpa_agrees(bank, upi)
                explanation = (
                    "M5 likely match: no full reference match, but "
                    f"{format_paise(bank.amount_paise)} "
                    f"matches on {bank.txn_date.isoformat()} and {upi.txn_date.isoformat()}; "
                    f"party similarity {similarity}/100, ref support {support}/100, "
                    f"VPA agreeable={vpa}. Re-run found a unique candidate, so status is suggested."
                )
                calc: dict[str, object] = {
                    "score": score,
                    "party_similarity": similarity,
                    "ref_support": support,
                    "vpa_agrees": vpa,
                    "date_gap": day_gap(bank.txn_date, upi.txn_date),
                    "window_days": config.window_days,
                }
                state.add_group(
                    group_type="likely",
                    rule_id="M5",
                    status="suggested",
                    score=score,
                    explanation=explanation,
                    calc=calc,
                    members=(
                        MemberDraft(bank.id, "bank", "primary"),
                        MemberDraft(upi.id, "upi", "primary"),
                    ),
                    evidence=_pair_evidence(bank, upi, explanation, calc),
                )
                state.consumed.update((bank.id, upi.id))
                continue
        state.mark_ambiguous(bank.id, list(candidates))
        for upi_id in candidates:
            state.mark_ambiguous(upi_id, [bank.id])

    for upi in upis:
        if upi.id in state.consumed:
            continue
        banks_for_upi = reverse[upi.id]
        if len(banks_for_upi) > 1:
            state.mark_ambiguous(upi.id, list(banks_for_upi))
            for bank_id in banks_for_upi:
                state.mark_ambiguous(bank_id, [upi.id])


def _settlement_hint(bank: AnalysisTxn) -> bool:
    tokens = {token for token in bank.narration_raw.upper().replace("-", " ").split() if token}
    if tokens & SETTLEMENT_TOKENS:
        return True
    upper = bank.narration_raw.upper()
    return any(phrase in upper for phrase in SETTLEMENT_PHRASES)


def _fee_variants(fee_components: tuple[FeeComponent, ...]) -> tuple[tuple[int, int], ...]:
    variants: set[tuple[int, int]] = {(0, 0)}
    for component in fee_components:
        if component.status == "confirmed":
            variants.add((component.fee_paise, component.gst_paise or 0))
    return tuple(sorted(variants))


def match_m3(
    state: MatchState,
    fee_components: tuple[FeeComponent, ...] = (),
) -> None:
    config = state.config
    variants = _fee_variants(fee_components)
    for bank in state.available_bank():
        if bank.id in state.consumed or effective_direction(bank) != "credit":
            continue
        if not _settlement_hint(bank):
            continue
        candidates = [
            txn
            for txn in state.available_upi()
            if effective_direction(txn) == "credit"
            and txn.id not in state.consumed
            and day_gap(bank.txn_date, txn.txn_date) <= config.window_days
        ]
        if not candidates or len(candidates) > config.max_group_members:
            continue
        candidates.sort(key=lambda txn: (txn.txn_date, txn.id))
        solutions: list[tuple[tuple[AnalysisTxn, ...], int, int]] = []
        max_size = min(config.max_group_members, len(candidates))
        found_size: int | None = None
        for size in range(1, max_size + 1):
            if found_size is not None and size > found_size:
                break
            level: list[tuple[tuple[AnalysisTxn, ...], int, int]] = []
            for subset in combinations(candidates, size):
                subtotal = sum(txn.amount_paise for txn in subset)
                for fee_paise, gst_paise in variants:
                    if subtotal + fee_paise + gst_paise == bank.amount_paise:
                        level.append((subset, fee_paise, gst_paise))
            if level:
                solutions.extend(level)
                if found_size is None:
                    found_size = size
        if not solutions:
            continue
        if len(solutions) > 1:
            involved = {txn.id for subset, _, _ in solutions for txn in subset}
            state.mark_ambiguous(bank.id, sorted(involved))
            for txn_id in involved:
                state.mark_ambiguous(txn_id, [bank.id])
            continue
        subset, fee_paise, gst_paise = solutions[0]
        subtotal = sum(txn.amount_paise for txn in subset)
        explanation = (
            f"M3 batch settlement: bank credit {format_paise(bank.amount_paise)} equals "
            f"UPI credits {format_paise(subtotal)} + fee {format_paise(fee_paise)} + GST "
            f"{format_paise(gst_paise)}; unique smallest subset of {len(subset)} row(s). "
            "Suggested pending user acceptance."
        )
        calc: dict[str, object] = {
            "bank_amount_paise": bank.amount_paise,
            "upi_sum_paise": subtotal,
            "fee_paise": fee_paise,
            "gst_paise": gst_paise,
            "member_count": len(subset),
            "window_days": config.window_days,
        }
        members = [MemberDraft(bank.id, "bank", "primary")]
        evidence = [
            EvidenceDraft(
                transaction_id=bank.id,
                side="bank",
                quote=bank.narration_raw,
                rule_explanation=explanation,
                calculation=calc,
            )
        ]
        for txn in subset:
            members.append(MemberDraft(txn.id, "upi", "member"))
            evidence.append(
                EvidenceDraft(
                    transaction_id=txn.id,
                    side="upi",
                    quote=txn.narration_raw,
                    rule_explanation=explanation,
                    calculation={"amount_paise": txn.amount_paise},
                )
            )
        state.add_group(
            group_type="batch",
            rule_id="M3",
            status="suggested",
            score=88,
            explanation=explanation,
            calc=calc,
            members=tuple(members),
            evidence=tuple(evidence),
        )
        state.consumed.add(bank.id)
        state.consumed.update(txn.id for txn in subset)
