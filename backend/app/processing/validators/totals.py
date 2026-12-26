"""V09 run-level totals sanity (informational, never blocks)."""

from __future__ import annotations

from app.schemas.common import CheckSeverity
from app.schemas.table import RowCheck


def check_totals_sanity(
    bank_total_paise: int,
    upi_total_paise: int,
    *,
    tolerance_paise: int | None = None,
) -> list[RowCheck]:
    """Warn when bank-side and UPI-side totals differ beyond tolerance.

    Default tolerance: max(100 paise, 1% of bank total). Returns a single
    V09 warn check when exceeded, otherwise an empty list.
    """
    diff = abs(bank_total_paise - upi_total_paise)
    if tolerance_paise is None:
        tolerance_paise = max(100, abs(bank_total_paise) // 100)
    if diff <= tolerance_paise:
        return []
    return [
        RowCheck(
            "V09",
            "totals_mismatch",
            CheckSeverity.warn,
            (
                f"bank total {format_paise(bank_total_paise)} vs UPI total "
                f"{format_paise(upi_total_paise)} differ by {format_paise(diff)} "
                f"(tolerance {format_paise(tolerance_paise)})"
            ),
            ("totals",),
        )
    ]


def format_paise(paise: int) -> str:
    sign = "-" if paise < 0 else ""
    units = abs(paise) // 100
    frac = abs(paise) % 100
    return f"{sign}{units}.{frac:02d}"
