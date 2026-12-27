"""Deterministic formatting helpers for analysis explanations."""

from __future__ import annotations

from datetime import date


def format_paise(amount_paise: int) -> str:
    sign = "-" if amount_paise < 0 else ""
    value = abs(amount_paise)
    rupees = value // 100
    paise = value % 100
    groups: list[str] = []
    while rupees >= 1000:
        groups.append(f"{rupees % 1000:03d}")
        rupees //= 1000
    integer = str(rupees)
    if groups:
        integer = f"{rupees},{','.join(reversed(groups))}"
    return f"{sign}₹{integer}.{paise:02d}"


def day_gap(left: date, right: date) -> int:
    return abs((left - right).days)
