"""Rule matrix: every N01-N11 and V01-V09 rule has a positive and a negative case."""

from __future__ import annotations

from datetime import date

from app.analysis.money import gst_18
from app.processing.errors import FileProcessingError
from app.processing.extractors import read_workbook
from app.processing.limits import MAX_FILE_BYTES, MAX_RAW_ROWS
from app.processing.normalizers import (
    classify_channel,
    extract_bank_party,
    normalize_linked_hint,
    parse_bank_row,
    parse_upi_row,
    tokenize,
)
from app.processing.normalizers.bank import match_fee_candidate
from app.processing.normalizers.dates import parse_date
from app.processing.validators import (
    check_totals_sanity,
    validate_balance_chain,
    validate_rows,
)
from app.schemas.common import AppStatus, Channel, Direction, RefQuality, TxnType
from app.schemas.table import StatementMeta
from tests.factories import bank_row

BANK_CELLS = {
    "date": "05/11/2026",
    "narration": "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
    "ref": "412345678901",
    "value_date": "05/11/2026",
    "withdrawal": "250.00",
    "deposit": "",
    "balance": "124975.00",
}

UPI_CELLS = {
    "date": "05/11/2026",
    "time": "09:15",
    "detail": "Paid to SWIGGY ₹250.00",
    "upi_ref": "UPI reference number: 412345678901",
    "bank_hint": "Paid by HDFC Bank 7679",
    "remark": "",
    "status": "SUCCESS",
}

PERIOD = StatementMeta(
    period_start=date(2026, 11, 1),
    period_end=date(2026, 11, 30),
    opening_balance_paise=125000000,
)


def _bank(cells: dict[str, str]) -> dict[str, str]:
    data = dict(BANK_CELLS)
    data.update(cells)
    return data


def _bank_row_checks(**cells):
    return parse_bank_row(_bank(cells), 0)


def _bank_rule_ids(**cells) -> set[str]:
    return {c.rule_id for c in _bank_row_checks(**cells).checks}


def _upi_rule_ids(**cells) -> set[str]:
    data = dict(UPI_CELLS)
    data.update(cells)
    row = parse_upi_row(data, 0)
    return {c.rule_id for c in row.checks}


def _neg_n01() -> bool:
    return "N01" not in _bank_rule_ids()


def _pos_n01() -> bool:
    return "N01" in _bank_rule_ids(date="not-a-date")


def _neg_n02() -> bool:
    return "N02" not in _bank_rule_ids()


def _pos_n02() -> bool:
    return "N02" in _bank_rule_ids(withdrawal="", deposit="", amount="0.00")


def _neg_n03() -> bool:
    return "N03" not in _bank_rule_ids()


def _pos_n03() -> bool:
    return "N03" in _bank_rule_ids(withdrawal="", deposit="", amount="")


def _neg_n04() -> bool:
    return (
        classify_channel("random grocery purchase") == Channel.OTHER
        and classify_channel("SMS ALERT CHRG") == Channel.CHARGE
        and classify_channel("NEFT DR-X") == Channel.NEFT
    )


def _pos_n04() -> bool:
    return (
        classify_channel("UPI-SWIGGY-swiggy@okaxis") == Channel.UPI
        and classify_channel("IB BILLPAY-AIRTEL") == Channel.BILLPAY
        and classify_channel("ATM CHRG") == Channel.CHARGE
        and classify_channel("UPI-ATM CHRG-@okaxis") == Channel.UPI
    )


def _neg_n05() -> bool:
    raw = "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST"
    row = parse_bank_row(_bank({}), 0)
    return tokenize("") == [] and row.txn is not None and row.txn.narration_raw == raw


def _pos_n05() -> bool:
    return tokenize("upi-swiggy@okaxis HDFC") == ["UPI", "SWIGGY@OKAXIS", "HDFC"]


def _neg_n06() -> bool:
    return "N06" not in _bank_rule_ids()


def _pos_n06() -> bool:
    return "N06" in _bank_rule_ids(
        ref="****1234",
        narration="UPI-SHOP-shop@okaxis-HDFC-****1234-STUFF",
    )


def _neg_n07() -> bool:
    row = parse_bank_row(_bank({"narration": "NEFT DR-HDFC0001234-ACME LIMITED"}), 0)
    return row.txn is not None and row.txn.vpa is None


def _pos_n07() -> bool:
    row = parse_bank_row(_bank({}), 0)
    return row.txn is not None and row.txn.vpa == "swiggy@okaxis"


def _neg_n08() -> bool:
    party = extract_bank_party("SMS ALERT CHRG", Channel.CHARGE)
    return party.counterparty is None and party.remarks is None


def _pos_n08() -> bool:
    party = extract_bank_party(
        "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST", Channel.UPI
    )
    return party.counterparty == "SWIGGY" and party.remarks == "BREAKFAST"


def _neg_n09() -> bool:
    row = parse_upi_row(dict(UPI_CELLS), 0)
    return (
        row.txn is not None
        and row.txn.app_status == AppStatus.success
        and row.txn.txn_type == TxnType.payment
    )


def _pos_n09() -> bool:
    failed = parse_upi_row({**UPI_CELLS, "status": "FAILED"}, 0)
    refund = parse_upi_row({**UPI_CELLS, "remark": "Refund"}, 0)
    return (
        failed.txn is not None
        and failed.txn.app_status == AppStatus.failed
        and refund.txn is not None
        and refund.txn.txn_type == TxnType.refund
    )


def _neg_n10() -> bool:
    row = parse_upi_row({**UPI_CELLS, "bank_hint": "Paid by HDFC Bank 7679"}, 0)
    return (
        normalize_linked_hint("") is None
        and row.txn is not None
        and row.txn.linked_account_hint == "bank:hdfc:7679"
        and "N10" not in {c.rule_id for c in row.checks}
    )


def _pos_n10() -> bool:
    row = parse_upi_row({**UPI_CELLS, "bank_hint": "Paid by Unknown Bank 1234"}, 0)
    return (
        normalize_linked_hint("Paid by State Bank of India XX84 | RuPay credit card")
        == "card:sbi"
        and row.txn is not None
        and row.txn.linked_account_hint == "unknown"
        and "N10" in {c.rule_id for c in row.checks}
    )


def _neg_n11() -> bool:
    upi_row = parse_bank_row(
        _bank(
            {
                "narration": "UPI-SWIGGY-swiggy@okaxis-412345678901-SMS",
                "ref": "412345678901",
            }
        ),
        0,
    )
    credit_row = parse_bank_row(
        _bank(
            {
                "narration": "SMS ALERT CHRG",
                "withdrawal": "",
                "deposit": "59.00",
                "ref": "",
            }
        ),
        0,
    )
    return (
        upi_row.txn is not None
        and upi_row.txn.fee_candidate_type is None
        and credit_row.txn is not None
        and credit_row.txn.fee_candidate_type is None
    )


def _pos_n11() -> bool:
    row = parse_bank_row(
        _bank(
            {
                "narration": "SMS ALERT CHRG",
                "withdrawal": "59.00",
                "deposit": "",
                "ref": "",
            }
        ),
        0,
    )
    return row.txn is not None and row.txn.fee_candidate_type == "sms_alert_charge"


def _neg_v01() -> bool:
    return "V01" not in {c.rule_id for c in validate_rows([bank_row()], PERIOD).get(0, ())}


def _pos_v01() -> bool:
    checks = validate_rows([bank_row(narration_raw="")], PERIOD).get(0, ())
    return "V01" in {c.rule_id for c in checks}


def _neg_v02() -> bool:
    checks = validate_rows([bank_row(txn_date=date(2026, 11, 5))], PERIOD).get(0, ())
    return "V02" not in {c.rule_id for c in checks}


def _pos_v02() -> bool:
    checks = validate_rows([bank_row(txn_date=date(2026, 10, 1))], PERIOD).get(0, ())
    return "V02" in {c.rule_id for c in checks}


def _neg_v03() -> bool:
    rows = [bank_row(row_index=0), bank_row(row_index=1, ref_id="412345678902")]
    return "V03" not in {c.rule_id for c in validate_rows(rows, PERIOD).get(1, ())}


def _pos_v03() -> bool:
    rows = [bank_row(row_index=0), bank_row(row_index=1)]
    return "V03" in {c.rule_id for c in validate_rows(rows, PERIOD).get(1, ())}


def _neg_v04() -> bool:
    rows = [bank_row(row_index=0, balance_after_paise=124975000)]
    return validate_balance_chain(rows, PERIOD) == {}


def _pos_v04() -> bool:
    rows = [
        bank_row(row_index=0, balance_after_paise=124975000),
        bank_row(row_index=1, balance_after_paise=124973000, ref_id="R2"),
    ]
    result = validate_balance_chain(rows, PERIOD)
    return "V04" in {c.rule_id for c in result.get(1, ())}


def _neg_v05() -> bool:
    rows = [bank_row(row_index=0, balance_after_paise=124975000)]
    return "V05" not in {c.rule_id for c in validate_balance_chain(rows, PERIOD).get(0, ())}


def _pos_v05() -> bool:
    rows = [bank_row(row_index=0, balance_after_paise=124975000)]
    result = validate_balance_chain(rows, StatementMeta())
    return "V05" in {c.rule_id for c in result.get(0, ())}


def _neg_v06() -> bool:
    rows = [
        bank_row(row_index=0, txn_date=date(2026, 11, 5), ref_id="R1"),
        bank_row(row_index=1, txn_date=date(2026, 11, 6), ref_id="R2"),
    ]
    return "V06" not in {c.rule_id for c in validate_rows(rows, PERIOD).get(1, ())}


def _pos_v06() -> bool:
    rows = [
        bank_row(row_index=0, txn_date=date(2026, 11, 6), ref_id="R1"),
        bank_row(row_index=1, txn_date=date(2026, 11, 5), ref_id="R2"),
    ]
    return "V06" in {c.rule_id for c in validate_rows(rows, PERIOD).get(1, ())}


def _neg_v07() -> bool:
    return "V07" not in _bank_rule_ids()


def _pos_v07() -> bool:
    return "V07" in _bank_rule_ids(withdrawal="100.00", deposit="50.00")


def _neg_v08() -> bool:
    try:
        read_workbook(b"Date,Narration\n05/11/2026,UPI-X\n", "small.csv")
    except FileProcessingError:
        return False
    return True


def _pos_v08() -> bool:
    codes = set()
    try:
        read_workbook(b"a" * (MAX_FILE_BYTES + 1), "big.xls")
    except FileProcessingError as exc:
        codes.add(exc.code)
    try:
        read_workbook(("line\n" * (MAX_RAW_ROWS + 1)).encode(), "many.csv")
    except FileProcessingError as exc:
        codes.add(exc.code)
    return codes == {"file_too_large", "too_many_rows"}


def _neg_v09() -> bool:
    return check_totals_sanity(1000000, 1000000) == []


def _pos_v09() -> bool:
    checks = check_totals_sanity(1000000, 1200000)
    return [c.rule_id for c in checks] == ["V09"]


CASES = {
    "N01": (_pos_n01, _neg_n01),
    "N02": (_pos_n02, _neg_n02),
    "N03": (_pos_n03, _neg_n03),
    "N04": (_pos_n04, _neg_n04),
    "N05": (_pos_n05, _neg_n05),
    "N06": (_pos_n06, _neg_n06),
    "N07": (_pos_n07, _neg_n07),
    "N08": (_pos_n08, _neg_n08),
    "N09": (_pos_n09, _neg_n09),
    "N10": (_pos_n10, _neg_n10),
    "N11": (_pos_n11, _neg_n11),
    "V01": (_pos_v01, _neg_v01),
    "V02": (_pos_v02, _neg_v02),
    "V03": (_pos_v03, _neg_v03),
    "V04": (_pos_v04, _neg_v04),
    "V05": (_pos_v05, _neg_v05),
    "V06": (_pos_v06, _neg_v06),
    "V07": (_pos_v07, _neg_v07),
    "V08": (_pos_v08, _neg_v08),
    "V09": (_pos_v09, _neg_v09),
}


def test_rule_matrix_covers_all_rule_ids():
    expected = {f"N{i:02d}" for i in range(1, 12)} | {f"V{i:02d}" for i in range(1, 10)}
    assert set(CASES) == expected


def test_rule_matrix_positive_and_negative():
    failures = []
    for rule_id, (positive, negative) in sorted(CASES.items()):
        if not positive():
            failures.append(f"{rule_id}: positive case did not trigger")
        if not negative():
            failures.append(f"{rule_id}: negative case triggered unexpectedly")
    assert not failures, failures


def test_gst_helpers_used_in_matrix():
    assert gst_18(3333) == 600
    assert parse_date("05/11/26") == date(2026, 11, 5)
    assert match_fee_candidate(["AMB", "CHRG"]) == "min_balance_penalty"
    assert Direction.debit.value == "debit"
    assert RefQuality.full.value == "full"
