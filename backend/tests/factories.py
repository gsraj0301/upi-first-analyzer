"""Shared row factories for validator/rule tests (no file I/O)."""

from __future__ import annotations

from datetime import date

from app.schemas.common import Channel, Direction, RefQuality, RowStatus, SourceSide
from app.schemas.table import NormTxn, ProcessedRow


def bank_txn(**overrides) -> NormTxn:
    data = {
        "source_side": SourceSide.bank,
        "txn_date": date(2026, 11, 5),
        "direction": Direction.debit,
        "amount_paise": 25000,
        "balance_after_paise": 124975000,
        "narration_raw": "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
        "channel": Channel.UPI,
        "ref_id": "412345678901",
        "ref_quality": RefQuality.full,
    }
    data.update(overrides)
    return NormTxn(**data)


def bank_row(
    row_index: int = 0,
    checks: tuple = (),
    status: RowStatus | None = None,
    **overrides,
) -> ProcessedRow:
    if status is None:
        status = RowStatus.flagged if checks else RowStatus.ok
    return ProcessedRow(
        row_index=row_index,
        cells={},
        txn=bank_txn(**overrides),
        checks=tuple(checks),
        status=status,
    )


def upi_txn(**overrides) -> NormTxn:
    data = {
        "source_side": SourceSide.upi,
        "txn_date": date(2026, 11, 5),
        "direction": Direction.debit,
        "amount_paise": 25000,
        "narration_raw": "Paid to SWIGGY ₹250.00",
        "channel": Channel.UPI,
        "ref_id": "412345678901",
        "ref_quality": RefQuality.full,
    }
    data.update(overrides)
    return NormTxn(**data)


def upi_row(
    row_index: int = 0,
    checks: tuple = (),
    status: RowStatus | None = None,
    **overrides,
) -> ProcessedRow:
    if status is None:
        status = RowStatus.flagged if checks else RowStatus.ok
    return ProcessedRow(
        row_index=row_index,
        cells={},
        txn=upi_txn(**overrides),
        checks=tuple(checks),
        status=status,
    )
