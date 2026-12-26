"""Processing pipeline: extract -> map -> normalize -> validate."""

from __future__ import annotations

from dataclasses import replace

from app.processing.extractors import read_workbook
from app.processing.limits import DEFAULT_SANITY_YEAR
from app.processing.mapping import map_hdfc_workbook
from app.processing.normalizers import parse_bank_row, parse_upi_row
from app.processing.normalizers.dates import parse_date
from app.processing.validators.balance import validate_balance_chain
from app.processing.validators.rows import validate_rows
from app.schemas.common import DocKind, RowStatus
from app.schemas.table import (
    DocumentMeta,
    MappedRow,
    ProcessedDocument,
    ProcessedRow,
    StatementMeta,
)


def _row_with_source_ref(row: MappedRow) -> dict[str, str]:
    return {**row.cells, "__source_ref__": row.source_ref}


def _merge_checks(
    rows: list[ProcessedRow], checks_by_row: dict[int, tuple]
) -> tuple[ProcessedRow, ...]:
    final_rows: list[ProcessedRow] = []
    for row in rows:
        extra = checks_by_row.get(row.row_index)
        if extra:
            row = replace(row, checks=row.checks + extra)
            if row.status == RowStatus.ok:
                row = replace(row, status=RowStatus.flagged)
        final_rows.append(row)
    return tuple(final_rows)


def process_bank_document(
    data: bytes,
    filename: str,
    *,
    provider: str = "auto",
    sanity_year: int = DEFAULT_SANITY_YEAR,
) -> ProcessedDocument:
    workbook = read_workbook(data, filename)
    table = map_hdfc_workbook(workbook, provider=provider)

    rows: list[ProcessedRow] = []
    for mapped in table.rows:
        row = parse_bank_row(_row_with_source_ref(mapped), mapped.row_index, sanity_year)
        rows.append(row)

    row_checks: dict[int, tuple] = {}
    row_checks.update(validate_rows(rows, table.metadata, sanity_year))
    row_checks.update(validate_balance_chain(rows, table.metadata))

    meta = DocumentMeta(
        kind=DocKind.bank_statement,
        provider="hdfc",
        parser_id="hdfc_excel",
        parser_version="1.0",
        source_format=workbook.source_format,
        statement=table.metadata,
    )
    return ProcessedDocument(meta=meta, rows=_merge_checks(rows, row_checks), checks=())


def process_upi_structured(
    rows_cells: list[dict[str, str]],
    meta: dict,
    *,
    sanity_year: int = DEFAULT_SANITY_YEAR,
) -> ProcessedDocument:
    period_start = meta.get("period_start")
    period_end = meta.get("period_end")

    if isinstance(period_start, str):
        period_start = parse_date(period_start)
    if isinstance(period_end, str):
        period_end = parse_date(period_end)

    statement = StatementMeta(
        period_start=period_start,
        period_end=period_end,
        account_masked=meta.get("account_masked"),
    )

    rows: list[ProcessedRow] = []
    for index, cells in enumerate(rows_cells):
        rows.append(parse_upi_row(dict(cells), index, sanity_year))

    row_checks = validate_rows(rows, statement, sanity_year)

    doc_meta = DocumentMeta(
        kind=DocKind.upi_report,
        provider="gpay",
        parser_id="gpay_structured",
        parser_version="1.0",
        source_format="structured",
        statement=statement,
    )
    return ProcessedDocument(meta=doc_meta, rows=_merge_checks(rows, row_checks), checks=())
