"""N02-N04, N06, N09-N10 UPI structured-row normalization."""

from __future__ import annotations

import re
from datetime import time

from app.analysis.money import parse_amount
from app.processing.normalizers.dates import parse_date
from app.processing.normalizers.text import _VPA_RE
from app.schemas.common import (
    AppStatus,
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
_AMOUNT_IN_DETAIL = re.compile(r"₹?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)")
_RUPEE_AMOUNT = re.compile(r"₹\s*([\d,]+(?:\.\d{1,2})?)")

_DIRECTION_PHRASES = ("paid to", "self transfer to", "received from")

_BANK_ALIASES = {
    "hdfc bank": "hdfc",
    "hdfc": "hdfc",
    "bank of india": "bank_of_india",
    "state bank of india": "sbi",
    "sbi": "sbi",
    "icici bank": "icici",
    "icici": "icici",
    "axis bank": "axis",
    "axis": "axis",
}
_BANK_ALIAS_SLUGS = {re.sub(r"[^a-z0-9]", "", k): v for k, v in _BANK_ALIASES.items()}


def _slug_bank(name: str) -> str | None:
    key = re.sub(r"[^a-z0-9]", "", name.strip().lower())
    return _BANK_ALIAS_SLUGS.get(key)


def normalize_linked_hint(hint: str | None) -> str | None:
    """N10 GPay linked-account hint -> canonical bank:<slug>:<last4> | card:<slug> | unknown."""
    if not hint:
        return None
    h = hint.strip()
    low = h.lower()
    if "credit card" in low or "debit card" in low or "rupay" in low:
        name = h.split("|")[0]
        m = re.search(r"(?i)(?:paid by|paid to)\s+(.+)", name)
        bank = (m.group(1) if m else name).strip(" -:")
        bank = re.sub(r"\s*[X*\d]{2,}\d{2,}\s*$", "", bank).strip(" -:")
        slug = _slug_bank(bank)
        return f"card:{slug}" if slug else "unknown"
    m = re.search(r"(?i)(?:paid by|paid to)\s+(.+?)\s+([x*\d]{2,}\d{2,})\b", h)
    if not m:
        return "unknown"
    bank = m.group(1).strip(" -:")
    last4 = re.sub(r"\D", "", m.group(2))[-4:]
    slug = _slug_bank(bank)
    return f"bank:{slug}:{last4}" if slug else "unknown"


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
    if 4 <= len(digits) <= 11:
        return RefQuality.partial
    return RefQuality.none


def extract_upi_ref(raw: str) -> tuple[str | None, RefQuality]:
    text = re.sub(r"(?i)upi\s*reference\s*number\s*:?\s*", "", raw or "").strip()
    if not text:
        return None, RefQuality.none
    tok = text.split()[0] if text.split() else text
    q = _classify_ref(tok)
    return (tok if q != RefQuality.none else None), q


def _direction_from_detail(detail: str) -> Direction | None:
    low = detail.lower()
    if low.startswith("paid to") or low.startswith("self transfer to"):
        return Direction.debit
    if low.startswith("received from"):
        return Direction.credit
    m = re.search(r"\b(debit|credit)\b", low)
    if m:
        return Direction(m.group(1))
    return None


def _counterparty_from_detail(detail: str) -> str | None:
    low = detail.lower()
    for phrase in _DIRECTION_PHRASES:
        if low.startswith(phrase):
            rest = detail[len(phrase):].strip()
            # cut at the ₹ amount (first number may be part of the name,
            # e.g. "SALON 99 SEVEN WELLS ₹100"); fall back for bare numbers
            m = _RUPEE_AMOUNT.search(rest) or _AMOUNT_IN_DETAIL.search(rest)
            end = m.start() if m else len(rest)
            name = rest[:end].strip()
            name = _VPA_RE.sub("", name).strip(" -|,:;")
            return name or None
    return None


def parse_upi_row(cells: dict[str, str], row_index: int, sanity_year: int = 2026) -> ProcessedRow:
    detail = cells.get("detail", "").strip()
    checks: list[RowCheck] = []

    # N01 date
    txn_date = parse_date(cells.get("date", ""))
    if not cells.get("date", "").strip() or txn_date is None:
        checks.append(RowCheck(
            "N01", "unparsed_date", CheckSeverity.error,
            f"could not parse date {cells.get('date', '')!r}", ("date",),
        ))

    txn_time = None
    time_raw = cells.get("time", "").strip()
    if time_raw:
        try:
            parts = time_raw.replace(".", ":").split(":")
            txn_time = time(int(parts[0]), int(parts[1]) if len(parts) > 1 else 0)
        except (ValueError, IndexError):
            pass

    # direction (N03)
    direction = _direction_from_detail(detail)
    cells_direction = cells.get("direction", "").strip().lower()
    if cells_direction in ("debit", "credit"):
        direction = Direction(cells_direction)
    if direction is None:
        checks.append(RowCheck(
            "N03", "missing_direction", CheckSeverity.error,
            "could not determine direction from UPI detail", ("detail",),
        ))

    # N02 amount — prefer the ₹-marked amount; digits inside the payee
    # name ("SALON 99 ...") or an account number must not win.
    m = _RUPEE_AMOUNT.search(detail) or _AMOUNT_IN_DETAIL.search(detail)
    amount_paise = None
    if m:
        parsed = parse_amount(m.group(1))
        if parsed is None:
            msg = f"could not parse amount {m.group(1)!r}"
            checks.append(RowCheck("N02", "unparsed_amount", CheckSeverity.error, msg, ("detail",)))
        elif parsed.paise == 0:
            msg = "zero amount"
            checks.append(RowCheck("N02", "unparsed_amount", CheckSeverity.error, msg, ("detail",)))
        else:
            amount_paise = abs(parsed.paise)
            if parsed.marker == "debit" or parsed.paise < 0:
                direction = Direction.debit
    if amount_paise is None:
        checks.append(
            RowCheck(
                "N02",
                "unparsed_amount",
                CheckSeverity.error,
                "no amount found in UPI detail",
                ("detail",),
            )
        )

    # N06 ref
    ref_id, ref_quality = extract_upi_ref(cells.get("upi_ref", ""))
    if ref_quality == RefQuality.masked:
        checks.append(RowCheck(
            "N06", "ref_masked", CheckSeverity.warn,
            "reference is masked; not usable for exact matching", ("upi_ref",),
        ))
    elif ref_quality == RefQuality.none:
        checks.append(RowCheck(
            "N06", "ref_missing", CheckSeverity.warn,
            "no usable UPI reference found", ("upi_ref",),
        ))

    # N07 VPA
    vpas = _VPA_RE.findall(detail)
    vpa = vpas[0] if vpas else None

    # N08 counterparty/remarks
    counterparty = _counterparty_from_detail(detail)
    remarks = cells.get("remark", "").strip() or None
    if remarks and counterparty and remarks == counterparty:
        remarks = None

    # N09 app status / txn type
    status_raw = cells.get("status", "").strip().upper()
    combined = f"{detail} {remarks or ''}".upper()
    failed = status_raw in {"FAILED", "DECLINED"} or "FAILED" in combined or "DECLINED" in combined
    pending = (
        status_raw in {"PENDING", "IN PROGRESS"}
        or "PENDING" in combined
        or "IN PROGRESS" in combined
    )
    if failed:
        app_status = AppStatus.failed
    elif pending:
        app_status = AppStatus.pending
    else:
        app_status = AppStatus.success

    combined_low = f"{detail} {remarks or ''}".lower()
    if "refund" in combined_low or "reversal" in combined_low:
        txn_type = TxnType.refund
    elif "self transfer" in combined_low:
        txn_type = TxnType.self_transfer
    else:
        txn_type = TxnType.payment

    # N10 linked-account hint
    linked_account_hint = normalize_linked_hint(cells.get("bank_hint", ""))
    hint = cells.get("bank_hint", "").strip()
    if hint and linked_account_hint == "unknown":
        checks.append(RowCheck(
            "N10", "unknown_bank_hint", CheckSeverity.warn,
            f"unrecognized linked-account hint {hint!r}", ("bank_hint",),
        ))

    txn = NormTxn(
        source_side=SourceSide.upi,
        txn_date=txn_date,
        txn_time=txn_time,
        direction=direction,
        amount_paise=amount_paise,
        narration_raw=detail,
        channel=Channel.UPI,
        ref_id=ref_id,
        ref_quality=ref_quality,
        vpa=vpa,
        counterparty=counterparty,
        remarks=remarks,
        linked_account_hint=linked_account_hint,
        app_status=app_status,
        txn_type=txn_type,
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
