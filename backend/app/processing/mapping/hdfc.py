"""HDFC statement mapping: semantic header detection + canonical column mapping."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from app.processing.errors import (
    HEADER_NOT_FOUND,
    NO_TRANSACTIONS_FOUND,
    PROVIDER_MISMATCH,
    TOO_MANY_ROWS,
    FileProcessingError,
)
from app.processing.limits import MAX_ROWS
from app.schemas.table import (
    MappedRow,
    RawSheet,
    RawWorkbook,
    StatementMeta,
)

CANONICAL_SLOTS = (
    "date",
    "narration",
    "ref",
    "value_date",
    "withdrawal",
    "deposit",
    "amount",
    "dr_cr",
    "balance",
)

# normalized label (alnum lowercase) -> canonical slot
SYNONYMS: dict[str, str] = {
    # date
    "date": "date",
    "txndate": "date",
    "transactiondate": "date",
    "postingdate": "date",
    "valuedt": "value_date",
    "valuedate": "value_date",
    # narration
    "narration": "narration",
    "particulars": "narration",
    "description": "narration",
    "remarks": "narration",
    "details": "narration",
    "detail": "narration",
    # reference
    "chqrefno": "ref",
    "chqno": "ref",
    "chequeno": "ref",
    "refno": "ref",
    "reference": "ref",
    # withdrawal / debit
    "withdrawalamt": "withdrawal",
    "withdrawal": "withdrawal",
    "debit": "withdrawal",
    "debitamount": "withdrawal",
    "paidout": "withdrawal",
    # deposit / credit
    "depositamt": "deposit",
    "deposit": "deposit",
    "credit": "deposit",
    "creditamount": "deposit",
    "paidin": "deposit",
    # single amount
    "amount": "amount",
    "txnamount": "amount",
    "transactionamount": "amount",
    # marker
    "drcr": "dr_cr",
    "drcr ": "dr_cr",
    "type": "dr_cr",
    "crdr": "dr_cr",
    # balance
    "closingbalance": "balance",
    "balance": "balance",
    "bal": "balance",
    "closingbal": "balance",
}

REQUIRED_SLOTS = ("date", "narration")


def _normalize_label(label: str) -> str:
    return re.sub(r"[^a-z0-9]", "", label.strip().lower())


def _map_header(cells: list[str]) -> dict[str, int]:
    """Canonical slot -> column index for one header row."""
    mapping: dict[str, int] = {}
    for idx, cell in enumerate(cells):
        norm = _normalize_label(cell)
        slot = SYNONYMS.get(norm)
        if slot and slot not in mapping:
            mapping[slot] = idx
    return mapping


def _header_score(mapping: dict[str, int]) -> bool:
    has_date = "date" in mapping
    has_narration = "narration" in mapping
    has_amount_pair = ("withdrawal" in mapping and "deposit" in mapping) or (
        "amount" in mapping
    )
    return bool(has_date and has_narration and has_amount_pair)


def _parse_period(text: str):
    m = re.search(
        r"(?i)statement\s*from\s*:?\s*(\d{1,2})/(\d{1,2})/(\d{4})"
        r"\s*to\s*:?\s*(\d{1,2})/(\d{1,2})/(\d{4})",
        text,
    )
    if not m:
        return None
    return (
        (int(m.group(3)), int(m.group(2)), int(m.group(1))),
        (int(m.group(6)), int(m.group(5)), int(m.group(4))),
    )


def _parse_last4(text: str) -> str | None:
    m = re.search(r"(?i)account[^\d]{0,60}?([Xx*\d]{2,}\d{2,})\b", text)
    if not m:
        return None
    tail = re.sub(r"[^0-9]", "", m.group(1))
    return tail[-4:] if len(tail) >= 4 else None


def _parse_balance(text: str, key: str) -> int | None:
    m = re.search(rf"(?i){key}[^\d]{{0,30}}([\d,]+\.\d{{1,2}})\b", text)
    if not m:
        return None
    try:
        return int(Decimal(m.group(1).replace(",", "")) * 100)
    except Exception:
        return None


@dataclass
class HdfcTable:
    headers: list[str]  # raw header labels
    header_row: int  # 0-based sheet row of the detected header
    rows: list[MappedRow]
    metadata: StatementMeta


def _sheet_header(sheet: RawSheet):
    for row_idx, row in enumerate(sheet.rows):
        mapping = _map_header(list(row))
        if _header_score(mapping):
            return row_idx, mapping
    return None


def _is_mask_row(cells: list[str]) -> bool:
    nonempty = [c for c in cells if c.strip()]
    if not nonempty:
        return False
    return all(set(c) <= {"*", " ", ""} for c in nonempty)


def map_hdfc_workbook(
    workbook: RawWorkbook,
    *,
    provider: str = "auto",
) -> HdfcTable:
    if provider not in ("auto", "hdfc"):
        raise FileProcessingError(
            PROVIDER_MISMATCH,
            f"provider '{provider}' is not supported for HDFC mapping in Phase 1",
        )

    preamble_parts: list[str] = []
    footer_parts: list[str] = []
    tables: list = []  # per sheet: (header_row_index, header_mapping) or None
    first_sheet_idx = -1
    first_header_row = -1
    first_raw_headers: list[str] = []

    for sheet_idx in range(len(workbook.sheets)):
        sheet = workbook.sheets[sheet_idx]
        detected = _sheet_header(sheet)
        tables.append(detected)
        if detected is None:
            # rows before any header in this sheet count as preamble metadata
            header_row_index = len(sheet.rows)
        else:
            header_row_index = detected[0]
            if first_sheet_idx < 0:
                first_sheet_idx = sheet_idx
                first_header_row = header_row_index
                first_raw_headers = list(sheet.rows[header_row_index])
        preamble_parts.extend(
            c.strip()
            for row in sheet.rows[:header_row_index]
            for c in row
            if c.strip()
        )

    preamble_text = " ".join(preamble_parts)
    period = _parse_period(preamble_text)
    account_masked = _parse_last4(preamble_text)
    opening = _parse_balance(preamble_text, "opening")
    closing = _parse_balance(preamble_text, "closing")
    base_meta = StatementMeta(
        period_start=date(*period[0]) if period else None,
        period_end=date(*period[1]) if period else None,
        account_masked=account_masked,
        opening_balance_paise=opening,
        closing_balance_paise=closing,
    )

    data_rows: list[MappedRow] = []
    ordinal = 0

    for sheet_idx in range(len(workbook.sheets)):
        sheet = workbook.sheets[sheet_idx]
        detected = tables[sheet_idx]
        if detected is None:
            continue
        header_row_index, header_mapping = detected
        raw_headers = list(sheet.rows[header_row_index])

        for row_idx in range(header_row_index + 1, len(sheet.rows)):
            cells = list(sheet.rows[row_idx])
            width = max(len(raw_headers), len(cells), 1)
            padded = list(cells) + [""] * (width - len(cells))
            slot_cells: dict[str, str] = {}
            for slot, col in header_mapping.items():
                slot_cells[slot] = padded[col].strip() if col < len(padded) else ""
            joined = " | ".join(slot_cells.values())
            if not any(slot_cells.values()):
                continue
            if _is_mask_row(padded):
                continue
            upper = joined.upper()
            if "END OF STATEMENT" in upper:
                break
            if "STATEMENT SUMMARY" in upper:
                tail_rows = sheet.rows[row_idx:]
                tail_width = max((len(r) for r in tail_rows), default=0)
                for col in range(tail_width):
                    col_text = " ".join(
                        r[col].strip()
                        for r in tail_rows
                        if col < len(r) and r[col].strip()
                    )
                    if col_text:
                        footer_parts.append(col_text)
                break
            if (
                not slot_cells.get("date")
                and not slot_cells.get("narration")
                and not slot_cells.get("withdrawal")
                and not slot_cells.get("deposit")
                and not slot_cells.get("amount")
            ):
                first_cell = padded[0].strip().upper() if padded else ""
                if first_cell.startswith(
                    (
                        "THIS IS A COMPUTER GENERATED",
                        "REGISTERED OFFICE",
                        "GSTN",
                        "---",
                    )
                ):
                    continue
            source_ref = f"{sheet.name}!R{row_idx + 1}C1:C{width}"
            data_rows.append(
                MappedRow(
                    row_index=ordinal,
                    cells=slot_cells,
                    source_ref=source_ref,
                )
            )
            ordinal += 1
            if ordinal > MAX_ROWS:
                raise FileProcessingError(
                    TOO_MANY_ROWS,
                    f"statement has more than {MAX_ROWS} data rows",
                )

    if first_sheet_idx < 0:
        raise FileProcessingError(
            HEADER_NOT_FOUND,
            "could not detect HDFC statement header row (expected Date, Narration, "
            "withdrawal/deposit or Amount)",
        )

    if not data_rows:
        raise FileProcessingError(
            NO_TRANSACTIONS_FOUND,
            "header detected but no transaction rows were found",
        )

    footer_text = " ".join(footer_parts)
    opening = base_meta.opening_balance_paise
    if opening is None and footer_text:
        opening = _parse_balance(footer_text, "opening")
    closing = base_meta.closing_balance_paise
    if closing is None and footer_text:
        closing = _parse_balance(footer_text, "closing")
    metadata = StatementMeta(
        period_start=base_meta.period_start,
        period_end=base_meta.period_end,
        account_masked=base_meta.account_masked,
        opening_balance_paise=opening,
        closing_balance_paise=closing,
    )

    return HdfcTable(
        headers=first_raw_headers,
        header_row=first_header_row,
        rows=data_rows,
        metadata=metadata,
    )
