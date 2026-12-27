"""Fee detection rules F01-F11 (pure, integer paise)."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.analysis.formatting import day_gap, format_paise
from app.analysis.models import AnalysisTxn, FeeComponent, FeeFindingDraft

TOKEN_RE = re.compile(r"[A-Z0-9]+")


@dataclass(frozen=True)
class FeeRule:
    rule_id: str
    fee_type: str
    patterns: tuple[str, ...]
    gst_expected: bool


FEE_RULES: tuple[FeeRule, ...] = (
    FeeRule(
        "F01",
        "sms_alert_charge",
        ("SMS ALERT CHRG", "SMS ALERT", "ALERT CHRG", "MSG CHRG", "SMS", "ALERT"),
        True,
    ),
    FeeRule(
        "F02",
        "min_balance_penalty",
        (
            "MIN BAL",
            "MINIMUM BALANCE",
            "MINBAL",
            "AMB CHRG",
            "AMB",
            "AVG BAL",
            "AVERAGE BAL",
            "NON MAINT",
            "PENALTY",
            "PENAL",
        ),
        False,
    ),
    FeeRule(
        "F03",
        "debit_card_fee",
        (
            "DEBIT CARD",
            "CARD FEE",
            "CARD ANNUAL",
            "ANNUAL FEE",
            "CARD RENEWAL",
            "CARD REISSUE",
            "CARD REPLACE",
            "CARD ISSUE",
        ),
        True,
    ),
    FeeRule(
        "F04",
        "statement_passbook_charge",
        (
            "DUPLICATE STMT",
            "ADDRESS UPDATE",
            "ADDRESS CHANGE",
            "STMT",
            "STATEMENT",
            "PASSBOOK",
        ),
        True,
    ),
    FeeRule(
        "F05",
        "mandate_bounce",
        (
            "MANDATE BOUNCE",
            "MANDATE FAIL",
            "MANDATE RETURN",
            "AUTOPAY FAIL",
            "ECS RETURN",
            "NACH RETURN",
        ),
        True,
    ),
    FeeRule(
        "F06",
        "cheque_return",
        (
            "CHEQUE RETURN",
            "CHEQUE BOUNCE",
            "CHQ RETURN",
            "CHQ BOUNCE",
            "I/W CHQ",
            "O/W CHQ",
            "CLG RETURN",
        ),
        True,
    ),
    FeeRule(
        "F07",
        "pg_settlement_fee",
        ("PG CHRG", "PG FEE", "SETTLEMENT FEE", "PAYMENT GATEWAY", "CHARGEBACK", "PSP", "MDR"),
        True,
    ),
    FeeRule(
        "F08",
        "cash_branch_service_charge",
        (
            "CASH DEP",
            "CASH WDL",
            "BRANCH CHRG",
            "CHEQUE BOOK",
            "CHQ BOOK",
            "LOCKER",
            "ATM CHRG",
        ),
        True,
    ),
    FeeRule(
        "F09",
        "gst_on_fee",
        ("GST CHRG", "CGST", "SGST", "IGST", "GST"),
        False,
    ),
)

F11_TOKENS = frozenset(
    {"CHRG", "CHARGE", "CHARGES", "FEE", "PENAL", "PENALTY", "FINE", "DEDUCTION"}
)
F11_PATTERNS = ("LATE FEE", "PENAL CHARGE", "CHARGES")
F05_RETURN_TOKENS = frozenset({"RETURN", "BOUNCE", "FAIL", "FAILED", "REJECT", "REVERSAL"})
F05_CONTEXT_TOKENS = frozenset({"ECS", "NACH", "MANDATE", "EMI", "AUTOPAY"})


@dataclass(frozen=True)
class FeeDetection:
    findings: tuple[FeeFindingDraft, ...]
    components: tuple[FeeComponent, ...]
    fee_flags: dict[str, str]


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.upper())


def gst_18(amount_paise: int) -> int:
    return int((amount_paise * 18 + 50) // 100)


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


def _match_f05(tokens: list[str]) -> str | None:
    base = _match_patterns(tokens, FEE_RULES[4].patterns)
    if base is not None:
        return base
    token_set = set(tokens)
    if "UMRN" in token_set and token_set & F05_RETURN_TOKENS:
        return "UMRN RETURN"
    if "BOUNCE" in token_set and token_set & F05_CONTEXT_TOKENS:
        return "MANDATE BOUNCE"
    return None


def _fee_guard(txn: AnalysisTxn) -> bool:
    if txn.side != "bank" or txn.direction != "debit" or txn.amount_paise <= 0:
        return False
    if txn.channel == "UPI" or "@" in txn.narration_raw:
        return False
    if txn.ref_quality == "full":
        return False
    if re.search(r"\b\d{12}\b", txn.narration_raw):
        return False
    return True


def _classification(txn: AnalysisTxn) -> tuple[FeeRule | None, str | None, str | None]:
    tokens = tokenize(txn.narration_raw)
    token_set = set(tokens)
    if "GST" in token_set or token_set & {"CGST", "SGST", "IGST"}:
        rule = FEE_RULES[8]
        gst_match = _match_patterns(tokens, rule.patterns) or "GST"
        return rule, gst_match, None
    for index, rule in enumerate(FEE_RULES[:8]):
        if index == 4:
            fee_match = _match_f05(tokens)
        else:
            fee_match = _match_patterns(tokens, rule.patterns)
        if fee_match is not None:
            return rule, fee_match, None
    f11_match = _match_patterns(tokens, F11_PATTERNS)
    if f11_match is not None or token_set & F11_TOKENS:
        token = f11_match or max(token_set & F11_TOKENS, key=lambda item: (len(item), item))
        return None, token, "F11"
    return None, None, None


def detect_fees(bank: list[AnalysisTxn]) -> FeeDetection:
    findings: list[FeeFindingDraft] = []
    components: list[FeeComponent] = []
    fee_flags: dict[str, str] = {}
    bases: list[tuple[AnalysisTxn, FeeRule, str]] = []
    gst_lines: list[AnalysisTxn] = []
    suspected: list[tuple[AnalysisTxn, str]] = []

    ordered = sorted(bank, key=lambda txn: (txn.txn_date, txn.amount_paise, txn.id))
    for txn in ordered:
        if not _fee_guard(txn):
            continue
        rule, matched, f11 = _classification(txn)
        if f11 == "F11" and matched is not None:
            suspected.append((txn, matched))
            fee_flags[txn.id] = "suspected_charge"
        elif rule is not None and rule.rule_id == "F09" and matched is not None:
            gst_lines.append(txn)
            fee_flags[txn.id] = rule.fee_type
        elif rule is not None and matched is not None:
            bases.append((txn, rule, matched))
            fee_flags[txn.id] = rule.fee_type

    used_gst: set[str] = set()
    for txn, rule, matched in bases:
        linked: AnalysisTxn | None = None
        expected = gst_18(txn.amount_paise) if rule.gst_expected else None
        if expected is not None:
            candidates = [
                line
                for line in gst_lines
                if line.id not in used_gst and day_gap(line.txn_date, txn.txn_date) <= 3
            ]
            candidates.sort(
                key=lambda line: (
                    day_gap(line.txn_date, txn.txn_date),
                    abs(line.amount_paise - expected),
                    line.txn_date,
                    line.id,
                )
            )
            if candidates:
                linked = candidates[0]
                used_gst.add(linked.id)
        total = txn.amount_paise + (linked.amount_paise if linked else 0)
        if linked is not None and expected is not None:
            confirmed = abs(linked.amount_paise - expected) <= 1
            status = "confirmed" if confirmed else "suspected"
            rule_id = "F10"
            gst_note = (
                f"GST line {linked.id} is {format_paise(linked.amount_paise)}; "
                f"expected 18% GST is {format_paise(expected)}"
            )
            if not confirmed:
                gst_note += " (outside the ±₹0.01 tolerance)"
            explanation = (
                f"F10 fee + GST pair: {rule.fee_type} charge matches {matched!r} "
                f"with {format_paise(txn.amount_paise)} fee. {gst_note}; total charge "
                f"{format_paise(total)}."
            )
        elif expected is not None:
            status = "confirmed"
            rule_id = rule.rule_id
            explanation = (
                f"F10 note: {rule.fee_type} charge matches {matched!r} at "
                f"{format_paise(txn.amount_paise)}; 18% GST would be "
                f"{format_paise(expected)} but no matching GST line was found."
            )
        else:
            status = "confirmed"
            rule_id = rule.rule_id
            explanation = (
                f"{rule.fee_type} charge matches {matched!r} at "
                f"{format_paise(txn.amount_paise)}; no GST expected."
            )
        findings.append(
            FeeFindingDraft(
                transaction_id=txn.id,
                fee_type=rule.fee_type,
                rule_id=rule_id,
                detected_amount_paise=txn.amount_paise,
                expected_gst_paise=expected,
                linked_transaction_id=linked.id if linked else None,
                status=status,
                explanation=explanation,
            )
        )
        components.append(
            FeeComponent(
                fee_txn_id=txn.id,
                fee_paise=txn.amount_paise,
                gst_paise=linked.amount_paise if linked else expected,
                gst_txn_id=linked.id if linked else None,
                rule_id=rule_id,
                fee_type=rule.fee_type,
                status=status,
                explanation=explanation,
            )
        )

    for line in sorted(gst_lines, key=lambda item: (item.txn_date, item.amount_paise, item.id)):
        if line.id in used_gst:
            continue
        findings.append(
            FeeFindingDraft(
                transaction_id=line.id,
                fee_type="gst_on_fee",
                rule_id="F09",
                detected_amount_paise=line.amount_paise,
                expected_gst_paise=None,
                linked_transaction_id=None,
                status="suspected",
                explanation=(
                    f"F09 explicit GST line {format_paise(line.amount_paise)} "
                    "could not be paired with a known fee."
                ),
            )
        )

    for txn, matched in suspected:
        findings.append(
            FeeFindingDraft(
                transaction_id=txn.id,
                fee_type="suspected_charge",
                rule_id="F11",
                detected_amount_paise=txn.amount_paise,
                expected_gst_paise=None,
                linked_transaction_id=None,
                status="suspected",
                explanation=(
                    f"F11 suspected fee: {format_paise(txn.amount_paise)} debit carries "
                    f"anchored charge token {matched!r} but matches no F01-F10 pattern."
                ),
            )
        )

    findings.sort(
        key=lambda finding: (
            finding.transaction_id,
            finding.linked_transaction_id or "",
            finding.rule_id,
        )
    )

    return FeeDetection(tuple(findings), tuple(components), fee_flags)
