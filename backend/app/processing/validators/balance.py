"""V04/V05 bank closing-balance chain validation (returns checks keyed by row index)."""

from __future__ import annotations

from app.analysis.money import format_inr
from app.schemas.common import CheckSeverity, Direction, SourceSide
from app.schemas.table import ProcessedRow, RowCheck, StatementMeta


def validate_balance_chain(
    rows: list[ProcessedRow], meta: StatementMeta
) -> dict[int, tuple[RowCheck, ...]]:
    """Return V04/V05 checks keyed by row index. Exact paise arithmetic only."""
    checks_by_row: dict[int, list[RowCheck]] = {}
    started = False
    prev: int | None = None

    def add(row: ProcessedRow, check: RowCheck) -> None:
        checks_by_row.setdefault(row.row_index, []).append(check)

    bank_rows: list[ProcessedRow] = []
    for row in rows:
        txn = row.txn
        if (
            txn is None
            or txn.source_side != SourceSide.bank
            or txn.balance_after_paise is None
            or txn.direction is None
            or txn.amount_paise is None
        ):
            continue
        bank_rows.append(row)
        if not started:
            started = True
            if meta.opening_balance_paise is None:
                add(
                    row,
                    RowCheck(
                        "V05",
                        "opening_balance_missing",
                        CheckSeverity.warn,
                        "opening balance not in statement metadata; "
                        "first row cannot be chain-verified",
                        ("balance",),
                    ),
                )
            prev = txn.balance_after_paise
            continue

        assert prev is not None
        signed = txn.amount_paise if txn.direction == Direction.credit else -txn.amount_paise
        expected = prev + signed
        if expected != txn.balance_after_paise:
            add(
                row,
                RowCheck(
                    "V04",
                    "balance_mismatch",
                    CheckSeverity.error,
                    f"expected closing balance {format_inr(expected)}, "
                    f"actual {format_inr(txn.balance_after_paise)}",
                    ("balance",),
                ),
            )
        prev = txn.balance_after_paise

    closing = meta.closing_balance_paise
    if closing is not None and bank_rows:
        last_row = bank_rows[-1]
        assert last_row.txn is not None
        actual = last_row.txn.balance_after_paise
        if actual is not None and actual != closing:
            add(
                last_row,
                RowCheck(
                    "V04",
                    "closing_balance_mismatch",
                    CheckSeverity.error,
                    f"statement closing balance {format_inr(closing)} does not match "
                    f"last row {format_inr(actual)}",
                    ("balance",),
                ),
            )

    return {k: tuple(v) for k, v in checks_by_row.items()}
