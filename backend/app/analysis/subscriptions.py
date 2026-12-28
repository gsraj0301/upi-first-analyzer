"""Subscription/recurring charge detection (pure, integer paise).

Flags UPI debits that recur on a fixed cadence (e.g. Netflix, Spotify, gym)
so users can spot hidden subscriptions they are still paying for.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass

from app.analysis.formatting import day_gap, format_paise
from app.analysis.models import AnalysisTxn, SubscriptionComponent, SubscriptionFindingDraft

TOKEN_RE = re.compile(r"[A-Z0-9]+")


@dataclass(frozen=True)
class SubscriptionRule:
    rule_id: str
    subscription_type: str
    patterns: tuple[str, ...]
    min_occurrences: int
    expected_interval_days: int
    amount_tolerance_paise: int


SUBSCRIPTION_RULES: tuple[SubscriptionRule, ...] = (
    SubscriptionRule(
        "S01",
        "video_streaming",
        ("NETFLIX", "AMAZON PRIME", "PRIME VIDEO", "HOTSTAR", "DISNEY", "SONY LIV", "ZEE5",
         "VOOT", "JIOCINEMA", "APPLE TV", "APPLETV"),
        2,
        30,
        500,
    ),
    SubscriptionRule(
        "S02",
        "music_streaming",
        ("SPOTIFY", "YOUTUBE MUSIC", "APPLE MUSIC", "JIO SAVAN", "GANA", "AMAZON MUSIC"),
        2,
        30,
        500,
    ),
    SubscriptionRule(
        "S03",
        "cloud_storage",
        ("GOOGLE ONE", "ICLOUD", "DROPBOX", "ONEDRIVE", "MEGA", "BOX"),
        2,
        30,
        500,
    ),
    SubscriptionRule(
        "S04",
        "gym_fitness",
        ("CULT", "CULTFIT", "GOLD'S GYM", "FITNESS", "GYM", "ZZEN", "OZEN"),
        2,
        30,
        1000,
    ),
    SubscriptionRule(
        "S05",
        "dating_social",
        ("TINDER", "BUMBLE", "HINGE", "MATCH", "TINDER GOLD", "BUMBLE BOOST"),
        2,
        30,
        500,
    ),
    SubscriptionRule(
        "S06",
        "news_media",
        ("ECONOMIC TIMES", "ET PRIME", "NEWSPAPER", "THE HINDU", "INDIAN EXPRESS", "SCRIBD"),
        2,
        30,
        500,
    ),
    SubscriptionRule(
        "S07",
        "software_saas",
        ("ADOBE", "MICROSOFT 365", "OFFICE 365", "ZOOM", "SLACK", "NOTION", "CANVA", "GRAMMARLY"),
        2,
        30,
        1000,
    ),
    SubscriptionRule(
        "S08",
        "gaming",
        ("PLAYSTATION", "XBOX", "STEAM", "EA PLAY", "UBISOFT", "NINTENDO"),
        2,
        30,
        1000,
    ),
    SubscriptionRule(
        "S09",
        "generic_subscription",
        ("SUBSCRIPTION", "MEMBERSHIP", "AUTOPAY", "RECURRING"),
        2,
        30,
        1000,
    ),
)

SUBSCRIPTION_TOKENS = frozenset(
    {
        "SUBSCRIPTION",
        "MEMBERSHIP",
        "RECURRING",
        "AUTOPAY",
        "MONTHLY",
        "YEARLY",
        "ANNUAL",
        "PREMIUM",
        "PLUS",
        "PRO",
    }
)


@dataclass(frozen=True)
class SubscriptionDetection:
    findings: tuple[SubscriptionFindingDraft, ...]
    components: tuple[SubscriptionComponent, ...]
    subscription_flags: dict[str, str]


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.upper())


def _contains_sequence(tokens: list[str], pattern: str) -> bool:
    needle = tokenize(pattern)
    if not needle:
        return False
    size = len(needle)
    return any(tokens[index : index + size] == needle for index in range(len(tokens) - size + 1))


def _match_patterns(tokens: list[str], patterns: tuple[str, ...]) -> str | None:
    matches = [pattern for pattern in patterns if _contains_sequence(tokens, pattern)]
    if not matches:
        return None
    return max(matches, key=lambda pattern: (len(tokenize(pattern)), len(pattern)))


def _classify_subscription(txn: AnalysisTxn) -> tuple[SubscriptionRule | None, str | None]:
    tokens = tokenize(txn.narration_raw)
    token_set = set(tokens)
    for rule in SUBSCRIPTION_RULES:
        match = _match_patterns(tokens, rule.patterns)
        if match is not None:
            return rule, match
    if token_set & SUBSCRIPTION_TOKENS:
        generic = next(
            (rule for rule in SUBSCRIPTION_RULES if rule.rule_id == "S09"), None
        )
        if generic is not None:
            token = max(token_set & SUBSCRIPTION_TOKENS, key=lambda item: (len(item), item))
            return generic, token
    return None, None


def _subscription_guard(txn: AnalysisTxn) -> bool:
    if txn.side != "upi" or txn.direction != "debit" or txn.amount_paise <= 0:
        return False
    if txn.app_status in {"failed", "pending"}:
        return False
    if txn.txn_type == "refund":
        return False
    return True


def _merchant_key(txn: AnalysisTxn) -> str:
    parts = []
    if txn.counterparty:
        parts.append(txn.counterparty.strip())
    if txn.remarks:
        parts.append(txn.remarks.strip())
    if parts:
        return " | ".join(parts).upper()
    return re.sub(r"\s+", " ", txn.narration_raw.strip()).upper()


def _group_transactions(
    txns: list[AnalysisTxn],
) -> dict[str, list[AnalysisTxn]]:
    groups: dict[str, list[AnalysisTxn]] = defaultdict(list)
    for txn in txns:
        if not _subscription_guard(txn):
            continue
        rule, matched = _classify_subscription(txn)
        if rule is None:
            continue
        groups[_merchant_key(txn)].append(txn)
    return dict(groups)


def _find_recurring(
    group_txns: list[AnalysisTxn], rule: SubscriptionRule
) -> list[tuple[list[AnalysisTxn], int]]:
    """Find chains of transactions at expected interval within tolerance.

    Returns list of (member_txns, total_paise) for each recurring chain found.
    """
    ordered = sorted(group_txns, key=lambda t: (t.txn_date, t.amount_paise, t.id))
    chains: list[list[AnalysisTxn]] = []
    current: list[AnalysisTxn] = []

    for txn in ordered:
        if not current:
            current = [txn]
            continue
        last = current[-1]
        gap = day_gap(last.txn_date, txn.txn_date)
        amount_ok = abs(txn.amount_paise - last.amount_paise) <= rule.amount_tolerance_paise
        interval_ok = abs(gap - rule.expected_interval_days) <= 7
        if amount_ok and interval_ok:
            current.append(txn)
        else:
            if len(current) >= rule.min_occurrences:
                chains.append(current)
            current = [txn]
    if len(current) >= rule.min_occurrences:
        chains.append(current)

    results: list[tuple[list[AnalysisTxn], int]] = []
    for chain in chains:
        total = sum(t.amount_paise for t in chain)
        results.append((chain, total))
    return results


def detect_subscriptions(txns: list[AnalysisTxn]) -> SubscriptionDetection:
    findings: list[SubscriptionFindingDraft] = []
    components: list[SubscriptionComponent] = []
    flags: dict[str, str] = {}

    groups = _group_transactions(txns)

    sort_index = 0
    for merchant_key, group_txns in groups.items():
        representative = group_txns[0]
        rule, matched = _classify_subscription(representative)
        if rule is None:
            continue
        chains = _find_recurring(group_txns, rule)
        for chain, total_paise in chains:
            amounts = [t.amount_paise for t in chain]
            avg_amount = total_paise // len(chain)
            first_date = min(t.txn_date for t in chain)
            last_date = max(t.txn_date for t in chain)
            gaps = [
                day_gap(chain[i].txn_date, chain[i + 1].txn_date)
                for i in range(len(chain) - 1)
            ]
            avg_gap = sum(gaps) // len(gaps) if gaps else 0
            monthly_paise = round(avg_amount * 30 / max(avg_gap, 1))
            annual_paise = monthly_paise * 12
            txn_ids = [t.id for t in chain]
            for t in chain:
                flags[t.id] = rule.subscription_type
            explanation = (
                f"{rule.rule_id} {rule.subscription_type}: {matched!r} recurs "
                f"{len(chain)} time(s) from {first_date.isoformat()} to {last_date.isoformat()} "
                f"avg gap {avg_gap} day(s), avg {format_paise(avg_amount)} per occurrence. "
                f"Estimated {format_paise(monthly_paise)}/month · {format_paise(annual_paise)}/year."
            )
            findings.append(
                SubscriptionFindingDraft(
                    transaction_id=chain[0].id,
                    subscription_type=rule.subscription_type,
                    rule_id=rule.rule_id,
                    matched_pattern=matched,
                    occurrence_count=len(chain),
                    first_date=first_date,
                    last_date=last_date,
                    avg_gap_days=avg_gap,
                    avg_amount_paise=avg_amount,
                    total_paise=total_paise,
                    monthly_paise=monthly_paise,
                    annual_paise=annual_paise,
                    member_transaction_ids=txn_ids,
                    status="suspected",
                    explanation=explanation,
                    sort_order=sort_index,
                )
            )
            components.append(
                SubscriptionComponent(
                    subscription_type=rule.subscription_type,
                    rule_id=rule.rule_id,
                    representative_transaction_id=chain[0].id,
                    occurrence_count=len(chain),
                    monthly_paise=monthly_paise,
                    annual_paise=annual_paise,
                    member_transaction_ids=txn_ids,
                    explanation=explanation,
                )
            )
            sort_index += 1

    findings.sort(
        key=lambda finding: (
            -finding.annual_paise,
            finding.transaction_id,
        )
    )
    components.sort(key=lambda component: (-component.annual_paise, component.representative_transaction_id))

    return SubscriptionDetection(tuple(findings), tuple(components), flags)
