"""Unit and fixture tests for Phase 3b PDF readers/parsers."""

from __future__ import annotations

from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace

import pytest
from tools.synth.pdf_writers import SYNTH_PDF_PASSWORD

from app.processing import pdf as pdf_package
from app.processing.errors import FileProcessingError
from app.processing.normalizers.upi import parse_upi_row
from app.processing.pdf import gpay as gpay_module
from app.processing.pdf import hdfc as hdfc_module
from app.processing.pdf.gpay import _normalize_time, _split_remark, parse_gpay_pdf
from app.processing.pdf.hdfc import parse_hdfc_pdf
from app.processing.pdf.reader import open_statement_pdf
from app.processing.pipeline import process_bank_document, process_upi_pdf

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
PDF_FIXTURES = FIXTURES / "pdf"
PDF_EXTRA = FIXTURES / "pdf_extra"


@contextmanager
def _fake_open_pdf(pages):
    yield SimpleNamespace(pages=pages)


def _fake_gpay_page(lines):
    return SimpleNamespace(lines=lines)


def _fake_hdfc_page(words):
    return SimpleNamespace(words=words)


def _word(text, x0, top, width=None):
    return SimpleNamespace(
        text=text,
        x0=x0,
        x1=x0 + (width if width is not None else max(8, len(text) * 4)),
        top=top,
        bottom=top + 8,
    )


def _hdfc_header(top=80):
    return [
        _word("Date", 24, top),
        _word("Narration", 88, top),
        _word("Chq./Ref.No.", 466, top),
        _word("Value Dt", 568, top),
        _word("Withdrawal Amt.", 628, top),
        _word("Deposit Amt.", 704, top),
        _word("Closing Balance", 774, top),
    ]


def test_pdf_package_exports():
    assert pdf_package.open_statement_pdf is open_statement_pdf
    assert pdf_package.parse_gpay_pdf is parse_gpay_pdf
    assert pdf_package.parse_hdfc_pdf is parse_hdfc_pdf


def test_normalize_time_handles_12_hour_edges():
    assert _normalize_time("12:05 AM") == "00:05"
    assert _normalize_time("12:05 PM") == "12:05"
    assert _normalize_time("1:05 AM") == "01:05"
    assert _normalize_time("1:05 PM") == "13:05"
    assert _normalize_time("23:59") == "23:59"
    assert _normalize_time("bad") == ""


def test_gpay_split_remark_keeps_card_suffix():
    assert _split_remark("Paid by HDFC Bank 7679 | Paid for SNACKS") == (
        "Paid by HDFC Bank 7679",
        "Paid for SNACKS",
    )
    assert _split_remark("Paid by HDFC Bank 7679 | Refund") == (
        "Paid by HDFC Bank 7679",
        "Refund",
    )
    card = "Paid by State Bank of India XX84 | RuPay credit card"
    assert _split_remark(card) == (card, "")


def test_gpay_parser_cross_page_and_adjacent_duplicate_dedupe(monkeypatch):
    pages = [
        _fake_gpay_page(
            [
                "Transaction statement",
                "Transaction statement period",
                "01 Nov, 2026 - 30 Nov, 2026",
                "05 Nov, 2026 Paid to SYNTH SHOP ₹10.00",
                "09:15 AM UPI reference number: 412345678901",
                "Transaction statement period",
            ]
        ),
        _fake_gpay_page(
            [
                "Transaction statement",
                "Paid by HDFC Bank 7679 | Paid for SNACKS",
                "with UPI Circle",
                "Page 1 of 2",
                "05 Nov, 2026 Paid to SYNTH SHOP ₹10.00",
                "09:15 AM UPI reference number: 412345678901",
                "Paid by HDFC Bank 7679 | Paid for SNACKS",
                "with UPI Circle",
                "05 Nov, 2026 Received from CUSTOMER ₹20.00",
                "08:00 PM",
                "Paid to Bank of India 0785",
            ]
        ),
    ]
    monkeypatch.setattr(
        gpay_module,
        "open_statement_pdf",
        lambda data, password=None, max_pages=200: _fake_open_pdf(pages),
    )
    monkeypatch.setattr(
        gpay_module, "page_lines", lambda page, **kwargs: list(page.lines)
    )
    rows, meta = parse_gpay_pdf(b"%PDF-fake")
    assert len(rows) == 2
    assert rows[0]["remark"] == "Paid for SNACKS\nwith UPI Circle"
    assert rows[0]["time"] == "09:15"
    assert rows[1]["time"] == "20:00"
    assert rows[1]["bank_hint"] == "Paid to Bank of India 0785"
    assert rows[1]["upi_ref"] == ""
    assert meta["period_start"] == "2026-11-01"
    assert meta["period_end"] == "2026-11-30"
    assert parse_upi_row(dict(rows[0]), 0).txn.amount_paise == 1000


def test_gpay_status_line_maps_to_status_cell(monkeypatch):
    pages = [
        _fake_gpay_page(
            [
                "Transaction statement",
                "05 Nov, 2026 Paid to BROKEN SHOP \u20b9150.00",
                "02:00 PM UPI reference number: 412345678907",
                "Status: FAILED",
                "Paid by HDFC Bank 7679",
                "05 Nov, 2026 Paid to WAITING SHOP \u20b9200.00",
                "02:05 PM UPI reference number: 412345678908",
                "Status: PENDING",
                "Paid by HDFC Bank 7679",
                "05 Nov, 2026 Paid to OK SHOP \u20b910.00",
                "02:10 PM UPI reference number: 412345678909",
                "Paid by HDFC Bank 7679",
            ]
        )
    ]
    monkeypatch.setattr(
        gpay_module,
        "open_statement_pdf",
        lambda data, password=None, max_pages=200: _fake_open_pdf(pages),
    )
    monkeypatch.setattr(
        gpay_module, "page_lines", lambda page, **kwargs: list(page.lines)
    )
    rows, _meta = parse_gpay_pdf(b"%PDF-fake")
    assert [row["status"] for row in rows] == ["FAILED", "PENDING", ""]
    failed = parse_upi_row(dict(rows[0]), 0)
    pending = parse_upi_row(dict(rows[1]), 1)
    ok = parse_upi_row(dict(rows[2]), 2)
    assert failed.txn.app_status.value == "failed"
    assert pending.txn.app_status.value == "pending"
    assert ok.txn.app_status.value == "success"
    assert failed.txn.remarks is None
    assert failed.txn.narration_raw == "Paid to BROKEN SHOP \u20b9150.00"


def test_gpay_parser_rejects_non_statement_and_empty_statement():
    with pytest.raises(FileProcessingError) as exc:
        parse_gpay_pdf((PDF_EXTRA / "not_gpay.pdf").read_bytes())
    assert exc.value.code == "not_a_statement"
    with pytest.raises(FileProcessingError) as exc:
        parse_gpay_pdf((PDF_EXTRA / "gpay_no_transactions.pdf").read_bytes())
    assert exc.value.code == "no_transactions_found"


def test_gpay_encrypted_fixture_password_paths():
    data = (PDF_EXTRA / "gpay_encrypted.pdf").read_bytes()
    with pytest.raises(FileProcessingError) as exc:
        process_upi_pdf(data)
    assert exc.value.code == "pdf_password_required"
    with pytest.raises(FileProcessingError) as exc:
        process_upi_pdf(data, password="definitely-wrong")
    assert exc.value.code == "pdf_password_invalid"
    doc = process_upi_pdf(data, password=SYNTH_PDF_PASSWORD)
    plain = process_upi_pdf((PDF_FIXTURES / "happy_exact_ref" / "upi.pdf").read_bytes())
    assert [row.txn for row in doc.rows] == [row.txn for row in plain.rows]
    assert [row.checks for row in doc.rows] == [row.checks for row in plain.rows]


def test_hdfc_parser_wrapped_narration_across_repeated_header_pages(monkeypatch):
    page1_words = [
        _word("Statement From 01/11/2026 To 30/11/2026", 24, 20),
        _word("Account No: XXXXXX7679", 24, 32),
        _word("Opening Balance: 1250000.00", 24, 44),
        *_hdfc_header(80),
        _word("05/11/2026", 24, 100),
        _word("UPI-LONG", 88, 100),
        _word("412345678901", 466, 100),
        _word("05/11/2026", 568, 100),
        _word("250.00", 650, 100),
        _word("1249750.00", 790, 100),
    ]
    page2_words = [
        *_hdfc_header(80),
        _word("NARRATION-PART2", 88, 100),
        _word("Page 2 of 2", 760, 560),
        _word("--- End Of Statement ---", 24, 575),
    ]
    pages = [_fake_hdfc_page(page1_words), _fake_hdfc_page(page2_words)]
    monkeypatch.setattr(
        hdfc_module,
        "open_statement_pdf",
        lambda data, password=None, max_pages=200: _fake_open_pdf(pages),
    )
    monkeypatch.setattr(hdfc_module, "_extract_words", lambda page: page.words)
    rows, meta, headers = parse_hdfc_pdf(b"%PDF-fake")
    assert len(rows) == 1
    assert rows[0]["narration"] == "UPI-LONG NARRATION-PART2"
    assert rows[0]["withdrawal"] == "250.00"
    assert rows[0]["balance"] == "1249750.00"
    assert meta.period_start.isoformat() == "2026-11-01"
    assert meta.period_end.isoformat() == "2026-11-30"
    assert meta.account_masked == "7679"
    assert meta.opening_balance_paise == 125000000
    assert "Narration" in headers


def test_hdfc_parser_header_not_found_and_no_rows(monkeypatch):
    monkeypatch.setattr(
        hdfc_module,
        "open_statement_pdf",
        lambda data, password=None, max_pages=200: _fake_open_pdf(
            [_fake_hdfc_page([_word("hello statement", 24, 100)])]
        ),
    )
    monkeypatch.setattr(hdfc_module, "_extract_words", lambda page: page.words)
    with pytest.raises(FileProcessingError) as exc:
        parse_hdfc_pdf(b"%PDF-fake")
    assert exc.value.code == "header_not_found"

    no_row_words = [
        *_hdfc_header(80),
        _word("*", 24, 100),
        _word("--- End Of Statement ---", 24, 112),
    ]
    monkeypatch.setattr(
        hdfc_module,
        "open_statement_pdf",
        lambda data, password=None, max_pages=200: _fake_open_pdf(
            [_fake_hdfc_page(no_row_words)]
        ),
    )
    with pytest.raises(FileProcessingError) as exc:
        parse_hdfc_pdf(b"%PDF-fake")
    assert exc.value.code == "no_transactions_found"


def test_hdfc_encrypted_fixture_password_paths():
    data = (PDF_EXTRA / "hdfc_encrypted.pdf").read_bytes()
    with pytest.raises(FileProcessingError) as exc:
        process_bank_document(data, "bank.pdf")
    assert exc.value.code == "pdf_password_required"
    with pytest.raises(FileProcessingError) as exc:
        process_bank_document(data, "bank.pdf", password="definitely-wrong")
    assert exc.value.code == "pdf_password_invalid"
    doc = process_bank_document(data, "bank.pdf", password=SYNTH_PDF_PASSWORD)
    plain = process_bank_document(
        (PDF_FIXTURES / "happy_exact_ref" / "bank.pdf").read_bytes(), "bank.pdf"
    )
    assert [row.txn for row in doc.rows] == [row.txn for row in plain.rows]
    assert doc.meta.statement == plain.meta.statement


def test_pdf_corrupt_and_not_pdf_are_parse_failed():
    for data, parser in (
        (b"%PDF-1.4 fake", parse_gpay_pdf),
        (b"not a pdf at all", parse_hdfc_pdf),
        (b"", parse_gpay_pdf),
    ):
        with pytest.raises(FileProcessingError) as exc:
            parser(data)
        assert exc.value.code == "parse_failed"


def test_pdf_page_cap():
    data = (PDF_FIXTURES / "refund_pair" / "upi.pdf").read_bytes()
    with pytest.raises(FileProcessingError) as exc:
        parse_gpay_pdf(data, max_pages=1)
    assert exc.value.code == "too_many_pages"
    bank_data = (PDF_FIXTURES / "mixed_channels_bank" / "bank.pdf").read_bytes()
    with pytest.raises(FileProcessingError) as exc:
        parse_hdfc_pdf(bank_data, max_pages=1)
    assert exc.value.code == "too_many_pages"
