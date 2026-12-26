"""Unit tests for V01-V09 validators (pure, keyed-by-row checks)."""

from __future__ import annotations

from datetime import date

from app.processing.validators import check_totals_sanity, validate_balance_chain, validate_rows
from app.schemas.common import CheckSeverity, Direction, RowStatus
from app.schemas.table import RowCheck, StatementMeta
from tests.factories import bank_row, upi_row

PERIOD = StatementMeta(
    period_start=date(2026, 11, 1),
    period_end=date(2026, 11, 30),
    opening_balance_paise=125000000,
)


def _ids(checks):
    return [c.rule_id for c in checks]


def _row_checks(result, row_index):
    return list(result.get(row_index, ()))


def test_validate_rows_v01_empty_narration():
    rows = [bank_row(narration_raw="")]
    result = validate_rows(rows, PERIOD)
    checks = _row_checks(result, 0)
    assert any(c.rule_id == "V01" and c.code == "required_fields" for c in checks)
    assert checks[0].severity == CheckSeverity.error
    assert checks[0].fields == ("narration",)


def test_validate_rows_v01_clean():
    result = validate_rows([bank_row()], PERIOD)
    assert "V01" not in _ids(result.get(0, ()))


def test_validate_rows_v02_before_period_start():
    rows = [bank_row(txn_date=date(2026, 10, 31))]
    checks = _row_checks(validate_rows(rows, PERIOD), 0)
    assert any(c.rule_id == "V02" and "before statement period start" in c.message for c in checks)


def test_validate_rows_v02_one_day_after_period_end_allowed():
    rows = [bank_row(txn_date=date(2026, 12, 1))]
    assert "V02" not in _ids(validate_rows(rows, PERIOD).get(0, ()))


def test_validate_rows_v02_two_days_after_period_end_flagged():
    rows = [bank_row(txn_date=date(2026, 12, 2))]
    checks = _row_checks(validate_rows(rows, PERIOD), 0)
    assert any(c.rule_id == "V02" and "1 day after" in c.message for c in checks)


def test_validate_rows_v02_year_sanity():
    rows = [
        bank_row(row_index=0, txn_date=date(1999, 12, 31)),
        bank_row(row_index=1, txn_date=date(2028, 1, 1)),
        bank_row(row_index=2, txn_date=date(2027, 12, 31)),
    ]
    result = validate_rows(rows, StatementMeta(), sanity_year=2026)
    assert "V02" in _ids(result[0])
    assert "V02" in _ids(result[1])
    assert "V02" not in _ids(result.get(2, ()))


def test_validate_rows_v03_duplicates_flag_later_rows_only():
    rows = [
        bank_row(row_index=0),
        bank_row(row_index=1),
    ]
    result = validate_rows(rows, PERIOD)
    assert "V03" not in _ids(result.get(0, ()))
    checks = _row_checks(result, 1)
    assert any(c.rule_id == "V03" and c.code == "duplicate_row" for c in checks)
    assert all(c.severity == CheckSeverity.warn for c in checks if c.rule_id == "V03")


def test_validate_rows_v03_distinct_ref_not_duplicate():
    rows = [
        bank_row(row_index=0, ref_id="412345678901"),
        bank_row(row_index=1, ref_id="412345678902"),
    ]
    result = validate_rows(rows, PERIOD)
    assert "V03" not in _ids(result.get(1, ()))


def test_validate_rows_v06_out_of_order_date():
    rows = [
        bank_row(row_index=0, txn_date=date(2026, 11, 6)),
        bank_row(row_index=1, txn_date=date(2026, 11, 5)),
    ]
    result = validate_rows(rows, PERIOD)
    assert "V06" not in _ids(result.get(0, ()))
    assert "V06" in _ids(result.get(1, ()))
    assert "V03" not in _ids(result.get(1, ()))


def test_validate_rows_v06_same_day_allowed():
    rows = [bank_row(row_index=0, ref_id="R1"), bank_row(row_index=1, ref_id="R2")]
    result = validate_rows(rows, PERIOD)
    assert result == {}


def test_validate_rows_does_not_mutate_rows():
    rows = [bank_row(txn_date=date(2026, 10, 1))]
    validate_rows(rows, PERIOD)
    assert rows[0].checks == ()
    assert rows[0].status == RowStatus.ok


def test_validate_balance_chain_ok():
    rows = [
        bank_row(row_index=0, amount_paise=25000, balance_after_paise=124975000),
        bank_row(
            row_index=1,
            direction=Direction.credit,
            amount_paise=10000,
            balance_after_paise=124985000,
            ref_id="412345678902",
        ),
    ]
    assert validate_balance_chain(rows, PERIOD) == {}


def test_validate_balance_chain_v05_missing_opening_only_first_row():
    meta = StatementMeta(period_start=date(2026, 11, 1), period_end=date(2026, 11, 30))
    rows = [
        bank_row(row_index=0, balance_after_paise=124975000),
        bank_row(
            row_index=1,
            balance_after_paise=124985000,
            ref_id="R2",
            direction=Direction.credit,
            amount_paise=10000,
        ),
    ]
    result = validate_balance_chain(rows, meta)
    checks0 = _row_checks(result, 0)
    assert [c.rule_id for c in checks0] == ["V05"]
    assert checks0[0].code == "opening_balance_missing"
    assert checks0[0].severity == CheckSeverity.warn
    assert result.get(1) is None


def test_validate_balance_chain_v05_not_emitted_when_opening_present():
    rows = [bank_row(row_index=0, balance_after_paise=124975000)]
    assert "V05" not in _ids(validate_balance_chain(rows, PERIOD).get(0, ()))


def test_validate_balance_chain_v04_mismatch_expected_vs_actual():
    rows = [
        bank_row(row_index=0, amount_paise=25000, balance_after_paise=124975000),
        bank_row(row_index=1, amount_paise=12000, balance_after_paise=124973000, ref_id="R2"),
    ]
    result = validate_balance_chain(rows, PERIOD)
    checks = _row_checks(result, 1)
    assert len(checks) == 1
    check = checks[0]
    assert check.rule_id == "V04"
    assert check.code == "balance_mismatch"
    assert check.severity == CheckSeverity.error
    assert "expected closing balance ₹12,49,630.00" in check.message
    assert "actual ₹12,49,730.00" in check.message


def test_validate_balance_chain_v04_closing_metadata_mismatch():
    meta = StatementMeta(
        period_start=date(2026, 11, 1),
        period_end=date(2026, 11, 30),
        opening_balance_paise=125000000,
        closing_balance_paise=99999999,
    )
    rows = [bank_row(row_index=0, amount_paise=25000, balance_after_paise=124975000)]
    result = validate_balance_chain(rows, meta)
    checks = _row_checks(result, 0)
    assert any(c.rule_id == "V04" and c.code == "closing_balance_mismatch" for c in checks)
    assert all(c.severity == CheckSeverity.error for c in checks if c.rule_id == "V04")


def test_validate_balance_chain_closing_metadata_matches():
    meta = StatementMeta(
        period_start=date(2026, 11, 1),
        period_end=date(2026, 11, 30),
        opening_balance_paise=125000000,
        closing_balance_paise=124975000,
    )
    rows = [bank_row(row_index=0, amount_paise=25000, balance_after_paise=124975000)]
    assert validate_balance_chain(rows, meta) == {}


def test_validate_balance_chain_skips_incomplete_rows():
    rows = [
        bank_row(row_index=0, direction=None, balance_after_paise=None),
        bank_row(row_index=1, balance_after_paise=124975000),
        upi_row(row_index=2, balance_after_paise=None),
    ]
    assert validate_balance_chain(rows, PERIOD) == {}


def test_validate_balance_chain_ignores_upi_rows():
    rows = [upi_row(row_index=0, balance_after_paise=123)]
    assert validate_balance_chain(rows, StatementMeta()) == {}


def test_check_totals_sanity_equal_or_within_tolerance():
    assert check_totals_sanity(25000, 25000) == []
    assert check_totals_sanity(1000000, 1000000 + 100) == []
    assert check_totals_sanity(1000000, 1000000 + 101, tolerance_paise=101) == []


def test_check_totals_sanity_mismatch_returns_v09_warn():
    checks = check_totals_sanity(1000000, 1200000)
    assert len(checks) == 1
    check = checks[0]
    assert isinstance(check, RowCheck)
    assert check.rule_id == "V09"
    assert check.code == "totals_mismatch"
    assert check.severity == CheckSeverity.warn
    assert "10000.00" in check.message
    assert "12000.00" in check.message
    assert "2000.00" in check.message


def test_check_totals_sanity_explicit_zero_tolerance():
    checks = check_totals_sanity(100, 101, tolerance_paise=0)
    assert [c.rule_id for c in checks] == ["V09"]
