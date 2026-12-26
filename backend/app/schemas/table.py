"""Canonical schemas for extracted rows, normalization, validation results."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, time

from app.schemas.common import (
    AppStatus,
    Channel,
    CheckSeverity,
    Direction,
    DocKind,
    RefQuality,
    RowStatus,
    SourceSide,
    TxnType,
)


@dataclass(frozen=True)
class RowCheck:
    """Row-level rule result stored in import_rows.checks_json."""

    rule_id: str  # catalog ID (N01..V09)
    code: str  # semantic sub-code (unparsed_date, balance_mismatch, ...)
    severity: CheckSeverity
    message: str
    fields: tuple[str, ...] = ()


@dataclass(frozen=True)
class RawSheet:
    name: str
    rows: tuple[tuple[str, ...], ...]  # display strings; row 0 = sheet row 1


@dataclass(frozen=True)
class RawWorkbook:
    sheets: tuple[RawSheet, ...]
    parser_id: str
    parser_version: str
    source_format: str


@dataclass(frozen=True)
class MappedRow:
    row_index: int  # 0-based data-row ordinal within this side
    cells: dict[str, str]  # canonical slot keys -> raw display strings
    source_ref: str  # e.g. "Sheet1!A22:G22"


@dataclass(frozen=True)
class StatementMeta:
    period_start: date | None = None
    period_end: date | None = None
    account_masked: str | None = None  # last-4 digits only
    opening_balance_paise: int | None = None
    closing_balance_paise: int | None = None


@dataclass(frozen=True)
class DocumentMeta:
    kind: DocKind
    provider: str  # "hdfc" | "gpay" | ...
    parser_id: str
    parser_version: str
    source_format: str  # xls | xlsx | csv | structured | pdf
    statement: StatementMeta = field(default_factory=StatementMeta)


@dataclass(frozen=True)
class NormTxn:
    """Canonical normalized transaction row (pre-DB, pure domain model)."""

    source_side: SourceSide
    txn_date: date | None = None
    txn_time: time | None = None
    direction: Direction | None = None
    amount_paise: int | None = None  # positive magnitude; sign encoded by direction
    balance_after_paise: int | None = None
    narration_raw: str = ""
    channel: Channel = Channel.OTHER
    ref_id: str | None = None
    ref_quality: RefQuality = RefQuality.none
    vpa: str | None = None
    counterparty: str | None = None
    remarks: str | None = None
    linked_account_hint: str | None = None
    app_status: AppStatus | None = None
    txn_type: TxnType = TxnType.other
    is_fee: bool = False
    fee_type: str | None = None
    category_id: str | None = None
    category_source: str | None = None
    category_rule: str | None = None
    fee_candidate_type: str | None = None  # transient N11 candidate, not persisted alone


@dataclass(frozen=True)
class ProcessedRow:
    row_index: int
    cells: dict[str, str]
    txn: NormTxn | None
    checks: tuple[RowCheck, ...]
    status: RowStatus
    source_ref: str = ""


@dataclass(frozen=True)
class ProcessedDocument:
    meta: DocumentMeta
    rows: tuple[ProcessedRow, ...]
    checks: tuple[RowCheck, ...]


def iter_rows(rows: Iterable[ProcessedRow]):
    return iter(rows)
