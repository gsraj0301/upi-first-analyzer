"""Table-driven tests for N03-N11 normalizers."""

import pytest

from app.processing.normalizers import (
    classify_channel,
    extract_bank_party,
    match_fee_candidate,
    normalize_linked_hint,
    parse_bank_row,
    parse_upi_row,
    tokenize,
)
from app.processing.normalizers.text import normalize_party_key
from app.schemas.common import Channel, Direction, RefQuality, RowStatus


def _bank_cells(**overrides):
    cells = {
        "date": "05/11/2026",
        "narration": "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
        "ref": "412345678901",
        "value_date": "05/11/2026",
        "withdrawal": "250.00",
        "deposit": "",
        "balance": "124975.00",
    }
    cells.update(overrides)
    return cells


def _row(cells):
    return parse_bank_row(cells, 0)


@pytest.mark.parametrize(
    "narration, expected",
    [
        ("UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST", Channel.UPI),
        ("UPI/AMAZON/amazon@okaxis/HDFC/412345678902/PURCHASE", Channel.UPI),
        ("NEFT DR-HDFC0001234-ACME LIMITED-UTR123456789012", Channel.NEFT),
        ("IMPS CR-9876543210-ACME LIMITED-UTR987654321098", Channel.IMPS),
        ("POS 123456 DOMINOS", Channel.POS),
        ("SMS ALERT CHRG", Channel.CHARGE),
        ("ATM CHRG", Channel.CHARGE),       # fee tokens win over ATM prefix
        ("MIN BAL PENALTY", Channel.CHARGE),
        ("random grocery purchase", Channel.OTHER),
    ],
)
def test_classify_channel(narration, expected):
    assert classify_channel(narration) == expected


@pytest.mark.parametrize(
    "tokens, expected",
    [
        (["SMS", "ALERT", "CHRG"], "sms_alert_charge"),
        (["MIN", "BAL", "PENALTY"], "min_balance_penalty"),
        (["AMB", "CHRG"], "min_balance_penalty"),
        (["DEBIT", "CARD", "FEE"], "debit_card_fee"),
        (["random", "charge"], None),
        (["grocery", "purchase"], None),
    ],
)
def test_match_fee_candidate(tokens, expected):
    assert match_fee_candidate(tokens) == expected


@pytest.mark.parametrize(
    "tok, expected",
    [
        ("412345678901", RefQuality.full),
        ("UTRHDFC000123456789012", RefQuality.full),
        ("****1234", RefQuality.masked),
        ("4521...", RefQuality.partial),
        ("1234", RefQuality.partial),
        ("SWIGGY", RefQuality.none),
    ],
)
def test_classify_ref(tok, expected):
    from app.processing.normalizers.bank import _classify_ref

    assert _classify_ref(tok) == expected


def test_bank_row_standard():
    row = _row(_bank_cells())
    assert row.status == RowStatus.ok
    t = row.txn
    assert t.txn_date.isoformat() == "2026-11-05"
    assert t.direction == Direction.debit
    assert t.amount_paise == 25000
    assert t.balance_after_paise == 12497500
    assert t.channel == Channel.UPI
    assert t.ref_id == "412345678901"
    assert t.ref_quality == RefQuality.full
    assert t.vpa == "swiggy@okaxis"
    assert t.counterparty == "SWIGGY"
    assert t.remarks == "BREAKFAST"
    assert not row.checks


def test_bank_row_both_columns_v07():
    row = _row(_bank_cells(withdrawal="100.00", deposit="50.00"))
    assert any(c.rule_id == "V07" for c in row.checks)


def test_bank_row_neither_n03():
    row = _row(_bank_cells(withdrawal="", deposit=""))
    assert any(c.rule_id == "N03" for c in row.checks)


def test_bank_row_single_amount_marker():
    cells = _bank_cells(withdrawal="", deposit="", amount="500.00 CR", dr_cr="")
    row = parse_bank_row(cells, 0)
    assert row.txn.direction == Direction.credit
    assert row.txn.amount_paise == 50000
    assert not row.checks


def test_bank_row_single_amount_sign():
    cells = _bank_cells(withdrawal="", deposit="", amount="-300.00")
    row = parse_bank_row(cells, 0)
    assert row.txn.direction == Direction.debit
    assert row.txn.amount_paise == 30000


def test_bank_row_masked_ref_warn():
    cells = _bank_cells(ref="****1234", narration="UPI-SHOP-shop@okaxis-HDFC-****1234-STUFF")
    row = parse_bank_row(cells, 0)
    assert row.txn.ref_id == "****1234"
    assert row.txn.ref_quality == RefQuality.masked
    assert any(c.rule_id == "N06" and c.code == "ref_masked" for c in row.checks)


def test_bank_row_ref_prefers_rrn_over_vpa_like_token():
    # Payee virtual addresses like SMRITILAMA5151OKAXIS match the UTR
    # shape; the trailing 12-digit RRN is the real transaction ref.
    cells = _bank_cells(
        ref="",
        narration=(
            "UPI-SMRITILAMA5151OKAXIS-***********15-1@OKAXIS-"
            "AIRP0000001-632790488395-DUN"
        ),
    )
    row = parse_bank_row(cells, 0)
    assert row.txn.ref_id == "632790488395"
    assert row.txn.ref_quality == RefQuality.full


def test_bank_row_fee_candidate():
    cells = _bank_cells(
        narration="SMS ALERT CHRG",
        withdrawal="59.00",
        deposit="",
        ref="",
    )
    row = parse_bank_row(cells, 0)
    assert row.txn.channel == Channel.CHARGE
    assert row.txn.direction == Direction.debit
    assert row.txn.fee_candidate_type == "sms_alert_charge"
    # masked VPA inside counterparty name must not create a UPI ref match
    cells2 = _bank_cells(
        narration="UPI-AMB COFFEE-amb@okaxis-HDFC-****-LATTE",
        withdrawal="45.00",
        ref="",
    )
    row2 = parse_bank_row(cells2, 0)
    assert row2.txn.fee_candidate_type is None
    assert row2.txn.channel == Channel.UPI


def test_tokenize():
    assert tokenize("UPI-SWIGGY/swiggy@okaxis HDFC-412345678901") == [
        "UPI",
        "SWIGGY",
        "SWIGGY@OKAXIS",
        "HDFC",
        "412345678901",
    ]


def test_extract_bank_party():
    party = extract_bank_party(
        "UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST", Channel.UPI
    )
    assert party.counterparty == "SWIGGY"
    assert party.remarks == "BREAKFAST"
    assert party.vpa == "swiggy@okaxis"

    party = extract_bank_party(
        "UPI/SWIGGY/swiggy@okaxis/HDFC/412345678901/BREAKFAST", Channel.UPI
    )
    assert party.counterparty == "SWIGGY"
    assert party.remarks == "BREAKFAST"


def test_normalize_party_key():
    assert (
        normalize_party_key("Amazon Payments Services Private Limited")
        == "AMAZON PAYMENTS SERVICES"
    )
    assert normalize_party_key("Flipkart Internet Pvt Ltd") == "FLIPKART INTERNET"


@pytest.mark.parametrize(
    "detail, direction, amount",
    [
        ("Paid to SWIGGY ₹250.00", Direction.debit, 25000),
        ("Received from ACME ₹100.50", Direction.credit, 10050),
        ("Self transfer to MYSELF ₹50.00", Direction.debit, 5000),
        ("Paid to SHOP ₹10 (failed)", Direction.debit, 1000),
    ],
)
def test_upi_row_direction_amount(detail, direction, amount):
    row = parse_upi_row(
        {
            "date": "05/11/2026",
            "time": "09:15",
            "detail": detail,
            "upi_ref": "UPI reference number: 412345678901",
            "bank_hint": "Paid by HDFC Bank 7679",
            "remark": "",
        },
        0,
    )
    assert row.txn.direction == direction
    assert row.txn.amount_paise == amount


@pytest.mark.parametrize(
    "detail, amount, counterparty",
    [
        ("Paid to SALON 99 SEVEN WELLS ₹100", 10000, "SALON 99 SEVEN WELLS"),
        ("Self transfer to Bank of India 0785 ₹2,500", 250000, "Bank of India 0785"),
        ("Paid to SHOP 2 GO ₹1,250.50", 125050, "SHOP 2 GO"),
    ],
)
def test_upi_row_amount_ignores_digits_in_name(detail, amount, counterparty):
    row = parse_upi_row(
        {
            "date": "09/11/2026",
            "time": "10:05",
            "detail": detail,
            "upi_ref": "UPI reference number: 631336936647",
            "bank_hint": "Paid by HDFC Bank 7679",
            "remark": "",
        },
        0,
    )
    assert row.txn.amount_paise == amount
    assert row.txn.counterparty == counterparty


def test_upi_row_status_and_type():
    row = parse_upi_row(
        {
            "date": "05/11/2026",
            "detail": "Paid to SHOP ₹10.00",
            "upi_ref": "",
            "bank_hint": "",
            "remark": "Refund",
            "status": "SUCCESS",
        },
        0,
    )
    assert row.txn.app_status.name == "success"
    assert row.txn.txn_type.name == "refund"

    row = parse_upi_row(
        {
            "date": "05/11/2026",
            "detail": "Paid to SHOP ₹10.00",
            "upi_ref": "",
            "bank_hint": "",
            "remark": "",
            "status": "FAILED",
        },
        0,
    )
    assert row.txn.app_status.name == "failed"


def test_upi_row_hints():
    assert normalize_linked_hint("Paid by HDFC Bank 7679") == "bank:hdfc:7679"
    assert normalize_linked_hint("Paid to Bank of India 0785") == "bank:bank_of_india:0785"
    card_hint = "Paid by State Bank of India XX84 | RuPay credit card"
    assert normalize_linked_hint(card_hint) == "card:sbi"
    assert normalize_linked_hint("Paid by Unknown Bank 1234") == "unknown"
    assert normalize_linked_hint("") is None

    row = parse_upi_row(
        {
            "date": "05/11/2026",
            "detail": "Paid to EXTERNAL SHOP ₹10.00",
            "upi_ref": "412345678901",
            "bank_hint": "Paid by Bank of India 0785",
            "remark": "",
        },
        0,
    )
    assert row.txn.linked_account_hint == "bank:bank_of_india:0785"
