"""Unit tests for GPay structured (Phase 1) UPI row normalization + validation."""

from __future__ import annotations

from datetime import date

from app.processing.pipeline import process_upi_structured
from app.schemas.common import (
    AppStatus,
    CheckSeverity,
    Direction,
    RefQuality,
    RowStatus,
    TxnType,
)

META = {"period_start": "2026-11-01", "period_end": "2026-11-30", "account_masked": None}


def _row(**overrides):
    cells = {
        "date": "05/11/2026",
        "time": "09:15",
        "detail": "Paid to SWIGGY ₹250.00",
        "upi_ref": "UPI reference number: 412345678901",
        "bank_hint": "Paid by HDFC Bank 7679",
        "remark": "Paid for BREAKFAST with UPI Circle",
        "status": "SUCCESS",
    }
    cells.update(overrides)
    return cells


def _process(rows, meta=None):
    return process_upi_structured(rows, META if meta is None else meta)


def _ids(row):
    return [c.rule_id for c in row.checks]


def test_structured_meta_parsing_and_normalization():
    doc = _process([_row()])
    assert doc.meta.parser_id == "gpay_structured"
    assert doc.meta.parser_version == "1.0"
    assert doc.meta.source_format == "structured"
    assert doc.meta.statement.period_start == date(2026, 11, 1)
    assert doc.meta.statement.period_end == date(2026, 11, 30)

    assert len(doc.rows) == 1
    row = doc.rows[0]
    assert row.status == RowStatus.ok
    txn = row.txn
    assert txn is not None
    assert txn.txn_date == date(2026, 11, 5)
    assert txn.txn_time.strftime("%H:%M") == "09:15"
    assert txn.direction == Direction.debit
    assert txn.amount_paise == 25000
    assert txn.ref_id == "412345678901"
    assert txn.ref_quality == RefQuality.full
    assert txn.counterparty == "SWIGGY"
    assert txn.remarks == "Paid for BREAKFAST with UPI Circle"
    assert txn.linked_account_hint == "bank:hdfc:7679"
    assert txn.app_status == AppStatus.success
    assert txn.txn_type == TxnType.payment
    assert row.checks == ()


def test_structured_debit_credit_direction():
    rows = [
        _row(detail="Paid to SWIGGY ₹250.00"),
        _row(detail="Received from ACME ₹100.50", date="06/11/2026"),
        _row(detail="Self transfer to MYSELF ₹50.00", date="07/11/2026"),
    ]
    doc = _process(rows)
    assert [r.txn.direction for r in doc.rows] == [
        Direction.debit,
        Direction.credit,
        Direction.debit,
    ]
    assert [r.txn.amount_paise for r in doc.rows] == [25000, 10050, 5000]
    assert doc.rows[2].txn.txn_type == TxnType.self_transfer


def test_structured_explicit_direction_cell_overrides_detail():
    row = _process([_row(direction="credit")]).rows[0]
    assert row.txn.direction == Direction.credit
    assert row.txn.amount_paise == 25000


def test_structured_missing_direction_and_amount_checks():
    rows = [_row(detail="something happened", upi_ref="", bank_hint="")]
    row = _process(rows).rows[0]
    ids = _ids(row)
    assert "N03" in ids
    assert "N02" in ids
    assert "N06" in ids
    assert row.status == RowStatus.flagged
    assert any(c.severity == CheckSeverity.error for c in row.checks)


def test_structured_ref_missing_and_masked_warns():
    missing = _process([_row(upi_ref="")]).rows[0]
    assert missing.txn.ref_id is None
    assert missing.txn.ref_quality == RefQuality.none
    assert any(c.rule_id == "N06" and c.code == "ref_missing" for c in missing.checks)

    masked = _process([_row(upi_ref="UPI reference number: ****1234")]).rows[0]
    assert masked.txn.ref_id == "****1234"
    assert masked.txn.ref_quality == RefQuality.masked
    assert any(c.rule_id == "N06" and c.code == "ref_masked" for c in masked.checks)


def test_structured_status_and_txn_type():
    rows = [
        _row(status="FAILED"),
        _row(status="PENDING", remark=""),
        _row(status="SUCCESS", remark="Refund"),
    ]
    doc = _process(rows)
    assert doc.rows[0].txn.app_status == AppStatus.failed
    assert doc.rows[1].txn.app_status == AppStatus.pending
    assert doc.rows[2].txn.app_status == AppStatus.success
    assert doc.rows[2].txn.txn_type == TxnType.refund


def test_structured_inline_failed_marker_in_detail():
    row = _process([_row(detail="Paid to SHOP ₹10.00 (failed)")]).rows[0]
    assert row.txn.app_status == AppStatus.failed


def test_structured_linked_account_hints():
    rows = [
        _row(bank_hint="Paid by HDFC Bank 7679"),
        _row(bank_hint="Paid by Bank of India 0785", date="06/11/2026"),
        _row(
            bank_hint="Paid by State Bank of India XX84 | RuPay credit card",
            date="07/11/2026",
        ),
    ]
    doc = _process(rows)
    assert [r.txn.linked_account_hint for r in doc.rows] == [
        "bank:hdfc:7679",
        "bank:bank_of_india:0785",
        "card:sbi",
    ]


def test_structured_unknown_bank_hint_warns():
    row = _process([_row(bank_hint="Paid by Unknown Bank 1234")]).rows[0]
    assert row.txn.linked_account_hint == "unknown"
    assert any(c.rule_id == "N10" and c.code == "unknown_bank_hint" for c in row.checks)


def test_structured_vpa_extraction_from_detail():
    row = _process([_row(detail="Paid to SWIGGY swiggy@okaxis ₹250.00")]).rows[0]
    assert row.txn.vpa == "swiggy@okaxis"
    assert row.txn.counterparty == "SWIGGY"


def test_structured_validators_merged_into_rows():
    rows = [
        _row(),
        _row(),  # duplicate of row 0 (V03)
        _row(detail="", upi_ref="", bank_hint="", date="04/11/2026"),  # V01 + V06
        _row(date="02/12/2026", upi_ref="UPI reference number: 412345678909"),
    ]
    doc = _process(rows)
    assert "V03" not in _ids(doc.rows[0])
    assert "V03" in _ids(doc.rows[1])
    assert "V01" in _ids(doc.rows[2])
    assert "V06" in _ids(doc.rows[2])
    assert "V02" in _ids(doc.rows[3])
    assert doc.rows[1].status == RowStatus.flagged
    assert any(
        c.rule_id == "V03" and c.severity == CheckSeverity.warn for c in doc.rows[1].checks
    )


def test_structured_error_validator_flags_row():
    rows = [
        _row(date="05/11/2026", upi_ref="UPI reference number: 412345678901"),
        _row(date="05/11/2026", upi_ref="UPI reference number: 412345678901"),
    ]
    doc = _process(rows)
    assert any(c.rule_id == "V03" for c in doc.rows[1].checks)
    assert doc.rows[1].status == RowStatus.flagged


def test_structured_date_one_day_after_period_allowed():
    rows = [_row(date="01/12/2026", upi_ref="UPI reference number: 412345678909")]
    doc = _process(rows)
    assert "V02" not in _ids(doc.rows[0])


def test_structured_refund_without_remark_status_success():
    row = _process([_row(remark="Refund")]).rows[0]
    assert row.txn.txn_type == TxnType.refund
    assert row.txn.app_status == AppStatus.success
