"""Unit tests for extractors: format sniffing, caps, xls/xlsx/csv parity."""

from __future__ import annotations

import io
import zipfile
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pytest

from app.processing.errors import FileProcessingError
from app.processing.extractors import read_workbook, sniff_format
from app.processing.extractors.base import _cell_to_str
from app.processing.limits import MAX_FILE_BYTES, MAX_RAW_ROWS

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "layouts" / "standard"


def _zip_bytes(names: list[str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name in names:
            zf.writestr(name, "x")
    return buf.getvalue()


def test_sniff_xls_ole2_magic():
    assert sniff_format(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1rest", "x.xls") == "xls"


def test_sniff_xlsx_zip_with_xl_prefix():
    assert sniff_format(_zip_bytes(["xl/workbook.xml", "docProps/core.xml"]), "x.xlsx") == "xlsx"


def test_sniff_pdf():
    assert sniff_format(b"%PDF-1.4\n%...", "statement.pdf") == "pdf"


def test_sniff_csv_text():
    assert sniff_format(b"Date,Narration\n05/11/2026,UPI-SWIGGY\n", "bank.csv") == "csv"


def test_sniff_utf8_bom_csv():
    data = "\ufeffDate,Narration\n".encode()
    assert sniff_format(data, "bank.csv") == "csv"


def test_sniff_binary_png_rejected():
    png = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR"
    with pytest.raises(FileProcessingError) as exc:
        sniff_format(png, "image.png")
    assert exc.value.code == "unsupported_file_type"


def test_sniff_zip_without_xl_rejected():
    data = _zip_bytes(["word/document.xml"])
    with pytest.raises(FileProcessingError) as exc:
        sniff_format(data, "statement.docx")
    assert exc.value.code == "unsupported_file_type"


def test_read_workbook_rejects_pdf_with_clear_code():
    with pytest.raises(FileProcessingError) as exc:
        read_workbook(b"%PDF-1.4 fake", "bank.pdf")
    assert exc.value.code == "unsupported_file_type"
    assert "Phase 3b" in exc.value.message


def test_read_workbook_rejects_oversized_file():
    data = b"a" * (MAX_FILE_BYTES + 1)
    with pytest.raises(FileProcessingError) as exc:
        read_workbook(data, "huge.xls")
    assert exc.value.code == "file_too_large"


def test_read_workbook_rejects_too_many_raw_rows():
    data = ("line\n" * (MAX_RAW_ROWS + 1)).encode()
    with pytest.raises(FileProcessingError) as exc:
        read_workbook(data, "long.csv")
    assert exc.value.code == "too_many_rows"


def test_read_workbook_corrupt_xlsx_is_parse_failed():
    data = _zip_bytes(["xl/workbook.xml"])
    with pytest.raises(FileProcessingError) as exc:
        read_workbook(data, "broken.xlsx")
    assert exc.value.code == "parse_failed"


def test_read_workbook_fixture_formats_parity():
    wbs = {
        fmt: read_workbook((FIXTURES / f"bank.{fmt}").read_bytes(), f"bank.{fmt}")
        for fmt in ("xls", "xlsx", "csv")
    }
    for fmt, wb in wbs.items():
        assert wb.source_format == fmt
        assert wb.parser_id == "hdfc_excel"
        assert wb.parser_version == "1.0"
        assert len(wb.sheets) == 1
        assert wb.sheets[0].name == "Sheet1"

    def padded(rows):
        width = max(len(r) for r in rows)
        return [tuple(r) + ("",) * (width - len(r)) for r in rows]

    xls_rows = padded(wbs["xls"].sheets[0].rows)
    assert xls_rows == padded(wbs["xlsx"].sheets[0].rows)
    assert xls_rows == padded(wbs["csv"].sheets[0].rows)
    assert len(xls_rows) == 10
    assert xls_rows[5][0] == "Date"
    assert xls_rows[6][0] == "*"
    assert xls_rows[9][0].startswith("This is a computer generated")


def test_read_workbook_csv_semicolon_delimiter():
    data = b"Date;Narration\n05/11/2026;UPI-SWIGGY\n"
    wb = read_workbook(data, "bank.csv")
    assert wb.sheets[0].rows[1] == ("05/11/2026", "UPI-SWIGGY")


def test_read_workbook_empty_raises_unsupported():
    with pytest.raises(FileProcessingError) as exc:
        read_workbook(b"\x00\x01\x02\x03", "empty.bin")
    assert exc.value.code == "unsupported_file_type"


def test_cell_to_str_conversions():
    assert _cell_to_str(None) == ""
    assert _cell_to_str("") == ""
    assert _cell_to_str(True) == "TRUE"
    assert _cell_to_str(False) == "FALSE"
    assert _cell_to_str(42) == "42"
    assert _cell_to_str(Decimal("250.00")) == "250"
    assert _cell_to_str(Decimal("250.50")) == "250.5"
    assert _cell_to_str(250.50) == "250.5"
    assert _cell_to_str(250.0) == "250"
    assert _cell_to_str(date(2026, 11, 5)) == "2026-11-05"
    assert _cell_to_str(datetime(2026, 11, 5, 9, 15)) == "2026-11-05"
    assert _cell_to_str("text") == "text"
