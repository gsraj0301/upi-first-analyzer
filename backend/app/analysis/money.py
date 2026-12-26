"""Deterministic money helpers: paise parsing/formatting and GST 18%.

Invariants (RULES.md §1):
- Money is integer paise everywhere; amounts are positive with explicit direction.
- Parse goes str -> Decimal -> int paise; no floats anywhere in money logic.
- GST uses ROUND_HALF_UP to whole paise.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

_CURRENCY_TOKENS = re.compile(r"(?:₹|rs\.?|inr)", re.IGNORECASE)
_TRAILING_MARKER = re.compile(r"\s+(DR|CR|DEBIT|CREDIT)\.?$", re.IGNORECASE)
_SINGLE_MARKER = re.compile(r"\s+([DC])\.?$", re.IGNORECASE)
_NEGATIVE = re.compile(r"^\s*\(|^\s*[-−]\s*")
_TRAILING_CLOSE = re.compile(r"\)\s*$")
_DECIMAL_NUM = re.compile(r"^\d{1,3}(?:,\d{3})*(?:\.\d{1,})?$|^\d+(?:\.\d{1,})?$")


@dataclass(frozen=True)
class AmountParse:
    paise: int  # signed magnitude; negative only from parentheses/leading sign
    marker: str | None = None  # "debit" | "credit" | None


def parse_amount(raw: str | None) -> AmountParse | None:
    """Parse a human money string into integer paise.

    Accepts currency markers, spaces, Indian comma grouping, parentheses/leading
    sign for negative, and trailing DR/CR/D/C markers. Returns None for invalid
    input; zero parses as 0 paise. Never uses float.
    """
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None

    negative = False
    if _NEGATIVE.match(text):
        negative = True
        text = text[1:].strip()

    text = _TRAILING_CLOSE.sub("", text)
    marker: str | None = None
    m = _TRAILING_MARKER.search(text)
    if m:
        marker = "credit" if m.group(1).upper().startswith("C") else "debit"
        text = text[: m.start()].strip()
    else:
        sm = _SINGLE_MARKER.search(text)
        if sm:
            marker = "credit" if sm.group(1).upper() == "C" else "debit"
            text = text[: sm.start()].strip()
    if text.startswith("+"):
        text = text[1:].strip()

    text = _CURRENCY_TOKENS.sub("", text)
    text = text.replace(",", "").replace(" ", "").strip()
    if not text:
        return None

    if not _DECIMAL_NUM.match(text):
        return None

    try:
        value = Decimal(text)
    except Exception:
        return None

    value = value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    paise = int((value * 100).to_integral_value(rounding=ROUND_HALF_UP))
    if negative:
        paise = -paise
    return AmountParse(paise=paise, marker=marker)


def parse_paise(raw: str) -> int | None:
    """Convenience: signed paise only, marker discarded."""
    parsed = parse_amount(raw)
    return parsed.paise if parsed is not None else None


def format_inr(paise: int) -> str:
    """Format integer paise as INR string with Indian digit grouping."""
    negative = paise < 0
    units = abs(paise) // 100
    paise_part = abs(paise) % 100
    digits = str(units)
    if len(digits) <= 3:
        grouped = digits
    else:
        groups = [digits[-3:]]
        rest = digits[:-3]
        while rest:
            groups.append(rest[-2:])
            rest = rest[:-2]
        grouped = ",".join(reversed(groups))
    sign = "-₹" if negative else "₹"
    return f"{sign}{grouped}.{paise_part:02d}"


def gst_18(fee_paise: int) -> int:
    """18% GST on fee paise, ROUND_HALF_UP to whole paise.

    Uses exact integer half-up: round_half_up(fee * 18 / 100).
    """
    if fee_paise < 0:
        return -gst_18(-fee_paise)
    return (fee_paise * 18 + 50) // 100


def total_with_gst(fee_paise: int) -> int:
    return fee_paise + gst_18(fee_paise)


def sum_paise(values) -> int:
    total = 0
    for value in values:
        total += int(value)
    return total
