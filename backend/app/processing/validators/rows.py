"""V01-V03, V06 row-level validation (returns checks keyed by row index)."""

from __future__ import annotations

import re
from datetime import timedelta

from app.schemas.common import CheckSeverity
from app.schemas.table import ProcessedRow, RowCheck, StatementMeta

_TEXT_SPLIT = re.compile(r"\s+")


def _normalize_text(text: str) -> str:
    return _TEXT_SPLIT.sub(" ", text or "").strip().upper()


def _duplicate_key(row: ProcessedRow) -> tuple | None:
    txn = row.txn
    if txn is None or txn.txn_date is None or txn.direction is None or txn.amount_paise is None:
        return None
    return (
        txn.txn_date,
        txn.direction,
        txn.amount_paise,
        _normalize_text(txn.narration_raw),
        txn.ref_id or "",
    )


def validate_rows(
    rows: list[ProcessedRow], meta: StatementMeta, sanity_year: int = 2026
) -> dict[int, tuple[RowCheck, ...]]:
    """Return V01/V02/V03/V06 checks keyed by row index (pure, no mutation)."""
    checks_by_row: dict[int, tuple[RowCheck, ...]] = {}
    prev_date = None
    seen: set[tuple] = set()

    for row in rows:
        txn = row.txn
        if txn is None:
            continue
        extra: list[RowCheck] = []

        # V01 required fields
        if not txn.narration_raw:
            extra.append(
                RowCheck(
                    "V01",
                    "required_fields",
                    CheckSeverity.error,
                    "narration is empty",
                    ("narration",),
                )
            )

        # V02 date sanity
        if txn.txn_date is not None:
            problems = []
            if meta.period_start is not None and txn.txn_date < meta.period_start:
                problems.append("before statement period start")
            if meta.period_end is not None and txn.txn_date > meta.period_end + timedelta(days=1):
                problems.append("more than 1 day after statement period end")
            if txn.txn_date.year < 2000 or txn.txn_date.year > sanity_year + 1:
                problems.append("date outside sane year range")
            if problems:
                extra.append(
                    RowCheck(
                        "V02",
                        "date_sanity",
                        CheckSeverity.warn,
                        "; ".join(problems),
                        ("txn_date",),
                    )
                )

        # V03 duplicates (flag later rows only)
        key = _duplicate_key(row)
        if key is not None:
            if key in seen:
                extra.append(
                    RowCheck(
                        "V03",
                        "duplicate_row",
                        CheckSeverity.warn,
                        "duplicate transaction row",
                        ("date", "direction", "amount", "narration", "ref"),
                    )
                )
            else:
                seen.add(key)

        # V06 date order
        if txn.txn_date is not None:
            if prev_date is not None and txn.txn_date < prev_date:
                extra.append(
                    RowCheck(
                        "V06",
                        "date_out_of_order",
                        CheckSeverity.warn,
                        f"date {txn.txn_date} is earlier than previous row date {prev_date}",
                        ("txn_date",),
                    )
                )
            prev_date = txn.txn_date

        if extra:
            checks_by_row[row.row_index] = tuple(extra)

    return checks_by_row
