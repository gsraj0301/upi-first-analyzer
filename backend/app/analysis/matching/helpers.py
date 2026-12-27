"""Pure matching primitives used by M1-M5 and open-item evidence."""

from __future__ import annotations

import re

from rapidfuzz import fuzz

from app.analysis.formatting import day_gap
from app.analysis.models import AnalysisTxn

PARTY_SUFFIXES = frozenset(
    {"ltd", "limited", "pvt", "private", "llp", "inc", "co", "company", "india"}
)
WORD_RE = re.compile(r"[a-z0-9]+")


def effective_direction(txn: AnalysisTxn) -> str:
    if txn.side == "upi" and txn.txn_type == "refund":
        return "credit"
    return txn.direction


def normalize_ref(ref: str | None) -> str | None:
    if not ref:
        return None
    normalized = re.sub(r"[^A-Z0-9]", "", ref.upper())
    normalized = normalized.lstrip("0")
    if len(normalized) < 4:
        return None
    return normalized


def full_ref_equal(left: AnalysisTxn, right: AnalysisTxn) -> bool:
    if left.ref_quality != "full" or right.ref_quality != "full":
        return False
    left_norm = normalize_ref(left.ref_id)
    right_norm = normalize_ref(right.ref_id)
    return bool(left_norm and right_norm and left_norm == right_norm)


def _mask_visible(pattern: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", re.sub(r"[*X]", "", pattern.upper()))


def ref_support(left: AnalysisTxn, right: AnalysisTxn) -> int:
    if full_ref_equal(left, right):
        return 100
    if not left.ref_id or not right.ref_id:
        return 0
    left_norm = normalize_ref(left.ref_id)
    right_norm = normalize_ref(right.ref_id)
    if not left_norm or not right_norm:
        return 0
    if left.ref_quality == "full" and right.ref_quality == "full":
        return 0
    if len(left_norm) >= 4 and len(right_norm) >= 4:
        if left_norm.endswith(right_norm) or right_norm.endswith(left_norm):
            return 100
        if left_norm in right_norm or right_norm in left_norm:
            return 100
    left_visible = _mask_visible(left.ref_id)
    right_visible = _mask_visible(right.ref_id)
    if len(left_visible) >= 4 and len(right_visible) >= 4:
        if left_visible[-4:] == right_visible[-4:]:
            return 100
    return 0


def normalize_party(value: str | None) -> str:
    if not value:
        return ""
    tokens = [token for token in WORD_RE.findall(value.lower()) if token not in PARTY_SUFFIXES]
    return " ".join(tokens)


def _party_text(txn: AnalysisTxn) -> str:
    if txn.counterparty:
        return normalize_party(txn.counterparty)
    if txn.vpa:
        return normalize_party(txn.vpa.split("@", 1)[0])
    return ""


def party_similarity(left: AnalysisTxn, right: AnalysisTxn) -> int:
    left_name = _party_text(left)
    right_name = _party_text(right)
    if not left_name or not right_name:
        return 0
    left_sorted = " ".join(sorted(left_name.split()))
    right_sorted = " ".join(sorted(right_name.split()))
    raw_ratio = fuzz.WRatio(left_name, right_name)
    sorted_ratio = fuzz.WRatio(left_sorted, right_sorted)
    token_ratio = fuzz.token_set_ratio(left_name, right_name)
    score = max(raw_ratio, sorted_ratio, token_ratio)
    return int(round(score))


def vpa_local(vpa: str | None) -> str:
    if not vpa:
        return ""
    local = vpa.split("@", 1)[0].lower()
    return re.sub(r"[^a-z0-9*]", "", local)


def vpa_agrees(left: AnalysisTxn, right: AnalysisTxn) -> bool:
    left_local = vpa_local(left.vpa)
    right_local = vpa_local(right.vpa)
    if not left_local or not right_local:
        return False
    if "*" not in left_local and "*" not in right_local:
        return left_local == right_local
    for masked, full in ((left_local, right_local), (right_local, left_local)):
        if "*" not in masked:
            continue
        visible = masked.replace("*", "")
        if len(visible) < 2:
            continue
        if full.startswith(visible) or full.endswith(visible) or visible in full:
            return True
    return False


def direction_compatible(left: AnalysisTxn, right: AnalysisTxn) -> bool:
    return effective_direction(left) == effective_direction(right)


def date_closeness(gap: int, window_days: int) -> int:
    if gap <= 0:
        return 100
    if gap > window_days:
        return 0
    denominator = max(1, window_days + 1)
    return max(0, 100 - (gap * 100) // denominator)


def m5_score(left: AnalysisTxn, right: AnalysisTxn, threshold: int, window_days: int) -> int:
    similarity = party_similarity(left, right)
    support = ref_support(left, right)
    vpa = vpa_agrees(left, right)
    if similarity < threshold and not vpa:
        return 0
    gap = day_gap(left.txn_date, right.txn_date)
    if similarity >= threshold and (vpa or support == 100):
        return 100
    if similarity < threshold and vpa:
        return 95
    closeness = date_closeness(gap, window_days)
    weighted = (70 * similarity + 20 * closeness + 10 * support + 50) // 100
    return int(weighted)
