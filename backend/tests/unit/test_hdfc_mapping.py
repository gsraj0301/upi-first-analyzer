"""Unit tests for HDFC statement mapping and header/metadata detection."""

from __future__ import annotations

from datetime import date

import pytest

from app.processing.errors import FileProcessingError
from app.processing.limits import MAX_ROWS
from app.processing.mapping.hdfc import (
    _header_score,
    _map_header,
    _normalize_label,
    _parse_balance,
    _parse_last4,
    _parse_period,
    map_hdfc_workbook,
)
from app.schemas.table import RawSheet, RawWorkbook

HEADER = (
    "Date",
    "Narration",
    "Chq./Ref.No.",
    "Value Dt",
    "Withdrawal Amt.",
    "Deposit Amt.",
    "Closing Balance",
)


def _workbook(sheets: list[tuple[str, list[tuple[str, ...]]]]) -> RawWorkbook:
    return RawWorkbook(
        sheets=tuple(RawSheet(name=name, rows=tuple(rows)) for name, rows in sheets),
        parser_id="hdfc_excel",
        parser_version="1.0",
        source_format="csv",
    )


def _statement_rows() -> list[tuple[str, ...]]:
    return [
        ("Statement From 01/11/2026 To 30/11/2026",),
        ("Account No: XXXXXX7679",),
        ("Opening Balance: 12,50,000.00",),
        ("Closing Balance: 12,49,750.00",),
        (),
        HEADER,
        ("*",) * 7,
        (
            "05/11/2026",
            "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
            "412345678901",
            "05/11/2026",
            "250.00",
            "",
            "12,49,750.00",
        ),
        ("--- End Of Statement ---",),
        ("This is a computer generated statement",),
    ]


def test_normalize_label():
    assert _normalize_label("Withdrawal Amt.") == "withdrawalamt"
    assert _normalize_label(" Dr/Cr ") == "drcr"
    assert _normalize_label("Chq./Ref.No.") == "chqrefno"


def test_map_header_synonyms_and_indices():
    mapping = _map_header(
        ["Date", "Narration", "Chq./Ref.No.", "Value Dt",
         "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"]
    )
    assert mapping == {
        "date": 0,
        "narration": 1,
        "ref": 2,
        "value_date": 3,
        "withdrawal": 4,
        "deposit": 5,
        "balance": 6,
    }


def test_map_header_single_amount_variant():
    mapping = _map_header(["Txn Date", "Particulars", "Ref No.", "Amount", "Dr/Cr", "Balance"])
    assert mapping == {
        "date": 0,
        "narration": 1,
        "ref": 2,
        "amount": 3,
        "dr_cr": 4,
        "balance": 5,
    }


def test_header_score():
    assert _header_score({"date": 0, "narration": 1, "withdrawal": 2, "deposit": 3})
    assert _header_score({"date": 0, "narration": 1, "amount": 2})
    assert not _header_score({"date": 0, "narration": 1})
    assert not _header_score({"date": 0, "withdrawal": 1, "deposit": 2})
    assert not _header_score({"narration": 0, "amount": 1})


def test_parse_period():
    assert _parse_period("Statement From 01/11/2026 To 30/11/2026") == (
        (2026, 11, 1),
        (2026, 11, 30),
    )
    assert _parse_period("Statement From 1/2/2026 to 28/2/2026") == (
        (2026, 2, 1),
        (2026, 2, 28),
    )
    assert _parse_period("no period here") is None


def test_parse_last4():
    assert _parse_last4("Account No: XXXXXX7679") == "7679"
    assert _parse_last4("Account Number: ****0785 ") == "0785"
    assert _parse_last4("Account 123456789012") == "9012"
    assert _parse_last4("no account info") is None


def test_parse_balance_indian_grouping():
    assert (
        _parse_balance("Opening Balance: 12,50,000.00", "opening") == 125000000
    )
    assert (
        _parse_balance("Closing Balance: 12,49,750.00", "closing") == 124975000
    )
    assert _parse_balance("Opening Balance: 1,250.50", "opening") == 125050
    assert _parse_balance("nothing", "opening") is None


def test_map_workbook_standard_statement():
    table = map_hdfc_workbook(_workbook([("Sheet1", _statement_rows())]))
    meta = table.metadata
    assert meta.period_start == date(2026, 11, 1)
    assert meta.period_end == date(2026, 11, 30)
    assert meta.account_masked == "7679"
    assert meta.opening_balance_paise == 125000000
    assert meta.closing_balance_paise == 124975000
    assert len(table.rows) == 1
    row = table.rows[0]
    assert row.row_index == 0
    assert row.cells["date"] == "05/11/2026"
    assert row.cells["withdrawal"] == "250.00"
    assert row.cells["deposit"] == ""
    assert row.cells["ref"] == "412345678901"
    assert row.cells["balance"] == "12,49,750.00"
    assert row.source_ref == "Sheet1!R8C1:C7"
    assert table.header_row == 5
    assert "Narration" in table.headers


def test_map_workbook_skips_mask_and_footer_rows():
    table = map_hdfc_workbook(_workbook([("Sheet1", _statement_rows())]))
    assert len(table.rows) == 1
    assert all("*" not in row.cells.get("date", "") for row in table.rows)


def test_map_workbook_multi_sheet_preamble_from_cover():
    cover = [
        ("Cover", ""),
        ("Statement From 01/11/2026 To 30/11/2026", ""),
        ("Account No: XXXXXX7679", ""),
        ("Opening Balance: 12,50,000.00", ""),
    ]
    data_sheet = [
        ("Confidential", ""),
        (),
        HEADER,
        ("*",) * 7,
        (
            "05/11/2026",
            "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
            "412345678901",
            "05/11/2026",
            "250.00",
            "",
            "12,49,750.00",
        ),
    ]
    table = map_hdfc_workbook(_workbook([("Cover", cover), ("Sheet1", data_sheet)]))
    assert len(table.rows) == 1
    assert table.metadata.account_masked == "7679"
    assert table.metadata.opening_balance_paise == 125000000
    assert table.rows[0].source_ref.startswith("Sheet1!R5")

    rows_only = map_hdfc_workbook(
        _workbook([("Cover", cover), ("Sheet1", data_sheet), ("Empty", [("junk",)])])
    )
    assert len(rows_only.rows) == 1


def test_parse_period_allows_colons_and_spacing():
    assert _parse_period(
        "Statement From  :  01/11/2026         To  :  30/11/2026"
    ) == ((2026, 11, 1), (2026, 11, 30))


def test_parse_balance_accepts_one_decimal():
    assert _parse_balance("Closing Bal 5989.9", "closing") == 598990
    assert _parse_balance("Closing Bal 5989.90", "closing") == 598990


def test_map_workbook_statement_summary_footer_stops_rows():
    rows = [
        ("Statement From  :  01/11/2026         To  :  30/11/2026",),
        ("Account No: XXXXXX7679",),
        (),
        HEADER,
        ("*",) * 7,
        (
            "05/11/2026",
            "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
            "412345678901",
            "05/11/2026",
            "250.00",
            "",
            "12,49,750.00",
        ),
        ("********",) * 7,
        ("STATEMENT SUMMARY  :-", "", "", "", "", "", ""),
        ("Opening Balance", "", "", "", "Debits", "Credits", "Closing Bal"),
        ("12,50,000.00", "", "", "", "250.00", "0.00", "12,49,750.0"),
        ("Generated On:", "26-Dec-2026 16:16", "Generated By:", "339572108", "", "", ""),
        ("---  End Of Statement ---",),
    ]
    table = map_hdfc_workbook(_workbook([("Sheet1", rows)]))
    assert len(table.rows) == 1
    meta = table.metadata
    assert meta.period_start == date(2026, 11, 1)
    assert meta.period_end == date(2026, 11, 30)
    assert meta.account_masked == "7679"
    assert meta.opening_balance_paise == 125000000
    assert meta.closing_balance_paise == 124975000


def test_map_workbook_provider_mismatch():
    with pytest.raises(FileProcessingError) as exc:
        map_hdfc_workbook(_workbook([("Sheet1", _statement_rows())]), provider="gpay")
    assert exc.value.code == "provider_mismatch"


def test_map_workbook_header_not_found():
    rows = [("Some Bank",), ("Date", "Narration"), ("05/11/2026", "x")]
    with pytest.raises(FileProcessingError) as exc:
        map_hdfc_workbook(_workbook([("Sheet1", rows)]))
    assert exc.value.code == "header_not_found"


def test_map_workbook_no_transactions_found():
    rows = [HEADER, ("*",) * 7, ("--- End Of Statement ---",)]
    with pytest.raises(FileProcessingError) as exc:
        map_hdfc_workbook(_workbook([("Sheet1", rows)]))
    assert exc.value.code == "no_transactions_found"


def test_map_workbook_too_many_rows():
    rows: list[tuple[str, ...]] = [HEADER]
    for i in range(MAX_ROWS + 1):
        rows.append(
            (
                "05/11/2026",
                f"UPI-SHOP-shop@okaxis-HDFC-412345678901-PAYMENT {i}",
                "412345678901",
                "05/11/2026",
                "10.00",
                "",
                "100.00",
            )
        )
    with pytest.raises(FileProcessingError) as exc:
        map_hdfc_workbook(_workbook([("Sheet1", rows)]))
    assert exc.value.code == "too_many_rows"


def test_map_workbook_missing_footer_and_extra_blank_rows():
    rows = [
        (),
        HEADER,
        (
            "05/11/2026",
            "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
            "412345678901",
            "",
            "250.00",
            "",
            "1249750.00",
        ),
        (""),
        (),
    ]
    table = map_hdfc_workbook(_workbook([("Sheet1", rows)]))
    assert len(table.rows) == 1
    assert table.metadata.opening_balance_paise is None
