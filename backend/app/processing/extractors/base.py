"""Workbook sniffing and raw extraction into app/schemas/table.py types.

Formats supported in Phase 1: .xls (xlrd), .xlsx (openpyxl), CSV (stdlib).
PDF is intentionally deferred to Phase 3b.
"""

from __future__ import annotations

import csv
import datetime as _dt
import io
import zipfile
from decimal import Decimal

import xlrd  # type: ignore[import-untyped]
from openpyxl import load_workbook  # type: ignore[import-untyped]

from app.processing.errors import (
    PARSE_FAILED,
    TOO_MANY_ROWS,
    UNSUPPORTED_FILE_TYPE,
    FileProcessingError,
)
from app.processing.limits import MAX_FILE_BYTES, MAX_RAW_ROWS
from app.schemas.table import RawSheet, RawWorkbook

OLE2_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
PDF_SIGNATURE = b"%PDF-"


def _decode_text(data: bytes) -> str | None:
    """Decode bytes as CSV-like text; reject binary payloads."""
    text = None
    for enc in ("utf-8-sig", "cp1252"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        return None
    sample = text[:4096]
    if "\x00" in text:
        return None
    if any(ord(ch) < 32 and ch not in "\t\n\r" for ch in sample):
        return None
    return text


def sniff_format(data: bytes, filename: str) -> str:
    """Magic-byte sniff; extension is only a fallback for error messages."""
    if data.startswith(OLE2_SIGNATURE):
        return "xls"
    if data.startswith(PDF_SIGNATURE):
        return "pdf"
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            if any(name.startswith("xl/") for name in zf.namelist()):
                return "xlsx"
    except (zipfile.BadZipFile, RuntimeError):
        pass
    if _decode_text(data) is not None:
        return "csv"
    raise FileProcessingError(
        UNSUPPORTED_FILE_TYPE,
        f"cannot decode {filename} as text or a known workbook format",
    )


def _cell_to_str(value) -> str:
    if value is None or value == "":
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, _dt.datetime):
        return value.date().isoformat()
    if isinstance(value, _dt.date):
        return value.isoformat()
    if isinstance(value, (int, Decimal)):
        dec = Decimal(value)
        if dec == dec.to_integral_value():
            return str(dec.to_integral_value())
        return format(dec, "f").rstrip("0").rstrip(".")
    if isinstance(value, float):
        dec = Decimal(repr(value))
        if dec == dec.to_integral_value():
            return str(dec.to_integral_value())
        return format(dec, "f").rstrip("0").rstrip(".")
    return str(value)


def _trim_trailing_empty(rows: list[list[str]]) -> list[list[str]]:
    while rows and all(not cell for cell in rows[-1]):
        rows.pop()
    return rows


def read_workbook(data: bytes, filename: str) -> RawWorkbook:
    """Read a workbook into RawWorkbook. Enforces size/raw-row caps."""
    if not data:
        raise FileProcessingError(
            PARSE_FAILED, 'upload file is empty'
        )

    if len(data) > MAX_FILE_BYTES:
        raise FileProcessingError(
            "file_too_large",
            f"{filename} exceeds {MAX_FILE_BYTES // (1024*1024)} MB upload cap",
        )

    fmt = sniff_format(data, filename)
    if fmt == "pdf":
        raise FileProcessingError(
            UNSUPPORTED_FILE_TYPE,
            "PDF statements are not supported in Phase 1 (planned for Phase 3b)",
        )

    sheets: list[RawSheet] = []
    total_rows = 0

    if fmt == "xls":
        try:
            book = xlrd.open_workbook(file_contents=data, on_demand=True)
            for idx in range(book.nsheets):
                sh = book.sheet_by_index(idx)
                rows: list[list[str]] = []
                for r in range(sh.nrows):
                    converted = []
                    for c in range(sh.ncols):
                        ctype = sh.cell_type(r, c)
                        if ctype == xlrd.XL_CELL_DATE:
                            dt = xlrd.xldate_as_datetime(
                                sh.cell_value(r, c), book.datemode
                            )
                            converted.append(dt.date().isoformat())
                        else:
                            converted.append(_cell_to_str(sh.cell_value(r, c)))
                    rows.append(converted)
                    total_rows += 1
                    if total_rows > MAX_RAW_ROWS:
                        raise FileProcessingError(
                            TOO_MANY_ROWS,
                            f"{filename} has more than {MAX_RAW_ROWS} raw rows",
                        )
                rows = _trim_trailing_empty(rows)
                sheets.append(
                    RawSheet(name=sh.name or f"Sheet{idx + 1}", rows=tuple(map(tuple, rows)))
                )
        except FileProcessingError:
            raise
        except Exception as exc:
            raise FileProcessingError(
                PARSE_FAILED, f"could not read Excel workbook {filename}: {exc}"
            ) from exc
        finally:
            if "book" in locals():
                book.release_resources()
    elif fmt == "xlsx":
        try:
            book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            for ws in book.worksheets:
                rows = []
                for row_vals in ws.iter_rows(values_only=True):
                    rows.append([_cell_to_str(v) for v in row_vals])
                total_rows += len(rows)
                if total_rows > MAX_RAW_ROWS:
                    raise FileProcessingError(
                        TOO_MANY_ROWS,
                        f"{filename} has more than {MAX_RAW_ROWS} raw rows",
                    )
                rows = _trim_trailing_empty(rows)
                sheets.append(
                    RawSheet(name=ws.title, rows=tuple(map(tuple, rows)))
                )
        except FileProcessingError:
            raise
        except Exception as exc:
            raise FileProcessingError(
                PARSE_FAILED, f"could not read XLSX workbook {filename}: {exc}"
            ) from exc
        finally:
            if "book" in locals():
                book.close()
    else:  # csv
        text = _decode_text(data)
        if text is None:
            raise FileProcessingError(UNSUPPORTED_FILE_TYPE, f"cannot decode {filename}")
        sample = "\n".join(text.splitlines()[:5])
        delim = ","
        try:
            sniffed = csv.Sniffer().sniff(sample, delimiters=",;\t")
            delim = sniffed.delimiter
        except csv.Error:
            delim = ","
        raw_rows = [
            [str(v) for v in row_vals]
            for row_vals in csv.reader(io.StringIO(text), delimiter=delim)
        ]
        total_rows += len(raw_rows)
        if total_rows > MAX_RAW_ROWS:
            raise FileProcessingError(
                TOO_MANY_ROWS,
                f"{filename} has more than {MAX_RAW_ROWS} raw rows",
            )
        rows = _trim_trailing_empty(raw_rows)
        sheets.append(RawSheet(name="Sheet1", rows=tuple(map(tuple, rows))))

    if not sheets:
        raise FileProcessingError(PARSE_FAILED, f"{filename} contains no sheets")

    return RawWorkbook(
        sheets=tuple(sheets),
        parser_id="hdfc_excel",
        parser_version="1.0",
        source_format=fmt,
    )
