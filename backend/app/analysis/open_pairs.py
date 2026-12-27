"""Evidence-bearing open pair detection for O06 and O07."""

from __future__ import annotations

from app.analysis.formatting import day_gap
from app.analysis.matching.helpers import (
    direction_compatible,
    full_ref_equal,
    party_similarity,
    ref_support,
    vpa_agrees,
)
from app.analysis.models import AnalysisConfig, AnalysisTxn
from app.analysis.open_items import PairOpenInfo, pair_open_info


def _reference_matches(left: AnalysisTxn, right: AnalysisTxn) -> bool:
    if full_ref_equal(left, right):
        return True
    if not left.ref_id or not right.ref_id:
        return False
    return ref_support(left, right) == 100


def annotate_open_pairs(
    remaining_bank: list[AnalysisTxn],
    remaining_upi: list[AnalysisTxn],
    config: AnalysisConfig,
) -> dict[str, PairOpenInfo]:
    paired: dict[str, PairOpenInfo] = {}
    used: set[str] = set()
    bank_ordered = sorted(remaining_bank, key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id))
    upi_ordered = sorted(remaining_upi, key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id))

    for bank in bank_ordered:
        if bank.id in used:
            continue
        candidates = [
            upi
            for upi in upi_ordered
            if upi.id not in used
            and bank.amount_paise != upi.amount_paise
            and direction_compatible(bank, upi)
            and day_gap(bank.txn_date, upi.txn_date) <= config.window_days
            and _reference_matches(bank, upi)
        ]
        if len(candidates) != 1:
            continue
        upi = candidates[0]
        reverse = [
            other
            for other in bank_ordered
            if other.id not in used
            and other.amount_paise != upi.amount_paise
            and direction_compatible(other, upi)
            and day_gap(other.txn_date, upi.txn_date) <= config.window_days
            and _reference_matches(other, upi)
        ]
        if len(reverse) != 1:
            continue
        used.update((bank.id, upi.id))
        paired[bank.id] = pair_open_info(bank, upi, "O06", config.window_days)
        paired[upi.id] = pair_open_info(upi, bank, "O06", config.window_days)

    max_gap = max(config.refund_window_days, 7)
    for bank in bank_ordered:
        if bank.id in used:
            continue
        candidates = [
            upi
            for upi in upi_ordered
            if upi.id not in used
            and bank.amount_paise == upi.amount_paise
            and direction_compatible(bank, upi)
            and config.window_days < day_gap(bank.txn_date, upi.txn_date) <= max_gap
            and (
                party_similarity(bank, upi) >= config.fuzzy_threshold
                or vpa_agrees(bank, upi)
                or ref_support(bank, upi) == 100
            )
        ]
        if len(candidates) != 1:
            continue
        upi = candidates[0]
        reverse = [
            other
            for other in bank_ordered
            if other.id not in used
            and other.amount_paise == upi.amount_paise
            and direction_compatible(other, upi)
            and config.window_days < day_gap(other.txn_date, upi.txn_date) <= max_gap
            and (
                party_similarity(other, upi) >= config.fuzzy_threshold
                or vpa_agrees(other, upi)
                or ref_support(other, upi) == 100
            )
        ]
        if len(reverse) != 1:
            continue
        used.update((bank.id, upi.id))
        paired[bank.id] = pair_open_info(bank, upi, "O07", config.window_days)
        paired[upi.id] = pair_open_info(upi, bank, "O07", config.window_days)

    return paired
