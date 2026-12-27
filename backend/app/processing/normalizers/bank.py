"""N02-N04, N06-N11 bank-row normalization."""

from __future__ import annotations

import re

from app.analysis.money import parse_amount
from app.processing.normalizers.dates import parse_date
from app.processing.normalizers.text import (
    _VPA_RE,
    extract_bank_party,
    tokenize,
)
from app.schemas.common import (
    Channel,
    CheckSeverity,
    Direction,
    RefQuality,
    RowStatus,
    SourceSide,
    TxnType,
)
from app.schemas.table import NormTxn, ProcessedRow, RowCheck

_UTR_RE = re.compile(r"^[A-Z0-9]{16,22}$")
_RRN_RE = re.compile(r"^\d{12}$")
_MASKED_RE = re.compile(r"\*")
_PARTIAL_RE = re.compile(r"…|\.\.\.")

_FEATURE_PATTERNS = [
    ("sms_alert_charge", ["sms alert", "alert chrg", "msg chrg", "sms", "alert", "msg", "chrg"]),
    ("min_balance_penalty", [
        "minimum balance", "average bal", "avg bal", "min bal", "minbal",
        "amb chrg", "non maint", "penal", "amb",
    ]),
    ("debit_card_fee", [
        "debit card fee", "card annual", "annual fee", "debit card", "card fee",
        "card renewal", "card reissue", "card replace", "card issue",
    ]),
    ("statement_passbook_charge", [
        "duplicate stmt", "statement", "passbook", "stmt",
        "address update", "address change",
    ]),
    ("mandate_bounce", [
        "nach return", "ecs return", "mandate return", "mandate fail",
        "autopay fail", "umrn", "bounce",
    ]),
    ("cheque_return", [
        "cheque return", "chq return", "cheque bounce", "chq bounce",
        "i/w chq", "o/w chq", "clg return",
    ]),
    ("pg_settlement_fee", [
        "settlement fee", "payment gateway", "pg chrg", "pg fee", "psp",
        "chargeback", "mdr",
    ]),
    ("cash_branch_service_charge", [
        "cash dep", "cash wdl", "branch chrg", "cheque book", "chq book",
        "locker", "atm chrg",
    ]),
]


def _zero_or_blank(cell: str | None) -> bool:
    return cell is None or cell.strip() in ("", "-", "0", "0.0", "0.00", "0.000")


def _money(cell: str | None) -> int | None:
    if _zero_or_blank(cell):
        return None
    parsed = parse_amount(cell)
    return parsed.paise if parsed is not None else None


def _starts_token(up: str, prefix: str) -> bool:
    return (
        up == prefix
        or up.startswith(prefix + " ")
        or up.startswith(prefix + "-")
        or up.startswith(prefix + "/")
    )


def classify_channel(narration: str) -> Channel:
    """N04 channel classification; UPI prefix always wins."""
    up = narration.upper().strip()
    if _starts_token(up, "UPI"):
        return Channel.UPI
    if match_fee_candidate(tokenize(narration)) and "@" not in narration:
        return Channel.CHARGE
    _PREFIX_ALIASES = {
        "IB BILLPAY": "BILLPAY",
    }
    for prefix in (
        "NEFT", "IMPS", "RTGS", "POS", "ATM", "CARD", "ACH",
        "IB BILLPAY", "BILLPAY", "CASH", "INTEREST", "INT",
    ):
        if _starts_token(up, prefix):
            return Channel(_PREFIX_ALIASES.get(prefix, prefix))
    return Channel.OTHER


def match_fee_candidate(tokens: list[str]) -> str | None:
    """N11 fee-token match: most specific (longest) pattern wins, catalog order breaks ties."""
    joined = " ".join(tokens).lower()
    best: str | None = None
    best_len = 0
    for fee_type, patterns in _FEATURE_PATTERNS:
        for pat in patterns:
            if pat in joined and len(pat) > best_len:
                best, best_len = fee_type, len(pat)
    return best


def _classify_ref(tok: str) -> RefQuality:
    digits = re.sub(r"\D", "", tok)
    if _RRN_RE.match(tok):
        return RefQuality.full
    if _UTR_RE.match(tok) and re.search(r"[A-Z]", tok) and re.search(r"\d", tok):
        return RefQuality.full
    if _MASKED_RE.search(tok) and re.search(r"\d", tok):
        return RefQuality.masked
    if _PARTIAL_RE.search(tok) and re.search(r"\d", tok):
        return RefQuality.partial
    if 4 <= len(digits) <= 11 and not re.fullmatch(r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}", tok):
        return RefQuality.partial
    return RefQuality.none


def extract_ref(narration: str, ref_cell: str, channel: Channel):
    """Return (ref_id, ref_quality). Masked refs are kept raw, never expanded."""
    cell = ref_cell.strip()
    best: str | None = None
    best_quality: RefQuality = RefQuality.none
    rank = {"full": 3, "partial": 2, "masked": 1, "none": 0}
    if cell and cell not in ("-", "NA", "N/A"):
        q = _classify_ref(cell)
        if q == RefQuality.full:
            return cell, RefQuality.full
        if q != RefQuality.none:
            best, best_quality = cell, q

    candidates = tokenize(narration)
    for tok in candidates:
        # A pure 12-digit RRN beats an alphanumeric UTR-shaped token:
        # UPI narrations embed payee virtual addresses (e.g.
        # NAME5151OKAXIS) that otherwise classify as full UTRs and
        # shadow the trailing RRN.
        if _RRN_RE.match(tok):
            return tok, RefQuality.full
        q = _classify_ref(tok)
        if q == RefQuality.none:
            continue
        if rank[q.value] > rank[best_quality.value]:
            best, best_quality = tok, q
    return best, best_quality


def parse_bank_row(cells: dict[str, str], row_index: int, sanity_year: int = 2026) -> ProcessedRow:
    narration_raw = cells.get("narration", "").strip()
    checks: list[RowCheck] = []

    # N01 date
    txn_date = parse_date(cells.get("date", ""))
    if not cells.get("date", "").strip() or txn_date is None:
        checks.append(RowCheck(
            "N01", "unparsed_date", CheckSeverity.error,
            f"could not parse date {cells.get('date', '')!r}", ("date",),
        ))

    # amounts + direction (N02/N03/V07)
    w = _money(cells.get("withdrawal"))
    dep = _money(cells.get("deposit"))
    if w is not None and w < 0:
        msg = "negative withdrawal amount"
        checks.append(RowCheck("N02", "unparsed_amount", CheckSeverity.error, msg, ("withdrawal",)))
        w = None
    if dep is not None and dep < 0:
        msg = "negative deposit amount"
        checks.append(RowCheck("N02", "unparsed_amount", CheckSeverity.error, msg, ("deposit",)))
        dep = None

    direction: Direction | None = None
    amount_paise: int | None = None
    both_populated = (w is not None and w > 0) and (dep is not None and dep > 0)

    if w is not None or dep is not None:
        if both_populated:
            checks.append(RowCheck(
                "V07", "conflicting_direction", CheckSeverity.error,
                "both withdrawal and deposit populated", ("withdrawal", "deposit"),
            ))
        elif w is not None and w > 0:
            direction = Direction.debit
            amount_paise = w
        else:
            direction = Direction.credit
            amount_paise = dep
    else:
        amt_raw = cells.get("amount", "")
        dr_cr = cells.get("dr_cr", "").strip().upper()
        if not amt_raw.strip():
            checks.append(RowCheck(
                "N02", "unparsed_amount", CheckSeverity.error,
                "amount missing or unparseable", ("amount",),
            ))
        else:
            parsed = parse_amount(amt_raw)
            if parsed is None:
                checks.append(RowCheck(
                    "N02", "unparsed_amount", CheckSeverity.error,
                    f"could not parse amount {amt_raw!r}", ("amount",),
                ))
            elif parsed.paise == 0:
                checks.append(RowCheck(
                    "N02", "unparsed_amount", CheckSeverity.error, "zero amount", ("amount",),
                ))
            else:
                if parsed.paise < 0:
                    direction = Direction.debit
                    amount_paise = -parsed.paise
                elif parsed.marker == "credit" or dr_cr in ("CR", "CREDIT", "C"):
                    direction = Direction.credit
                    amount_paise = parsed.paise
                elif parsed.marker == "debit" or dr_cr in ("DR", "DEBIT", "D"):
                    direction = Direction.debit
                    amount_paise = parsed.paise
                else:
                    checks.append(RowCheck(
                        "N03", "missing_direction", CheckSeverity.error,
                        "no DR/CR marker or sign on amount", ("amount", "dr_cr"),
                    ))

    if direction is None and not any(c.rule_id in ("N03", "V07") for c in checks):
        checks.append(RowCheck(
            "N03", "missing_direction", CheckSeverity.error,
            "direction could not be determined", ("withdrawal", "deposit", "amount"),
        ))

    # balance
    balance_raw = cells.get("balance", "")
    balance_after_paise = None
    if balance_raw.strip():
        balance_after_paise = _money(balance_raw)
        if balance_after_paise is None:
            checks.append(RowCheck(
                "V05", "balance_unavailable", CheckSeverity.warn,
                f"unparseable closing balance {balance_raw!r}", ("balance",),
            ))

    channel = classify_channel(narration_raw)

    # N06 ref
    ref_id, ref_quality = extract_ref(narration_raw, cells.get("ref", ""), channel)
    if ref_quality == RefQuality.masked:
        checks.append(RowCheck(
            "N06", "ref_masked", CheckSeverity.warn,
            "reference is masked; not usable for exact matching", ("ref",),
        ))
    elif channel == Channel.UPI and ref_quality == RefQuality.none:
        checks.append(RowCheck(
            "N06", "ref_missing", CheckSeverity.warn,
            "no usable UPI reference found", ("ref",),
        ))

    # N07 VPA
    vpas = _VPA_RE.findall(narration_raw)
    vpa = vpas[0] if vpas else None

    # N08 counterparty/remarks
    party = extract_bank_party(narration_raw, channel)
    counterparty = party.counterparty
    remarks = party.remarks

    # N09 bank side
    txn_type = TxnType.other
    app_status = None

    # N11 fee candidate (transient; final classification is Phase 3a)
    fee_candidate_type = None
    if (
        direction == Direction.debit
        and channel in (Channel.CHARGE, Channel.OTHER)
        and "@" not in narration_raw
        and ref_quality != RefQuality.full
    ):
        fee_candidate_type = match_fee_candidate(tokenize(narration_raw))

    txn = NormTxn(
        source_side=SourceSide.bank,
        txn_date=txn_date,
        direction=direction,
        amount_paise=amount_paise,
        balance_after_paise=balance_after_paise,
        narration_raw=narration_raw,
        channel=channel,
        ref_id=ref_id,
        ref_quality=ref_quality,
        vpa=vpa,
        counterparty=counterparty,
        remarks=remarks,
        linked_account_hint=None,
        app_status=app_status,
        txn_type=txn_type,
        fee_candidate_type=fee_candidate_type,
    )

    status = RowStatus.flagged if checks else RowStatus.ok
    return ProcessedRow(
        row_index=row_index,
        cells=cells,
        txn=txn,
        checks=tuple(checks),
        status=status,
        source_ref=cells.get("__source_ref__", ""),
    )
