"""Unit tests for app.analysis.money."""

import pytest

from app.analysis.money import (
    AmountParse,
    format_inr,
    gst_18,
    parse_amount,
    parse_paise,
    sum_paise,
    total_with_gst,
)


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("₹250.00", AmountParse(paise=25000, marker=None)),
        ("Rs 1,23,456.78", AmountParse(paise=12345678, marker=None)),
        ("INR 50", AmountParse(paise=5000, marker=None)),
        ("(1,234.50)", AmountParse(paise=-123450, marker=None)),
        ("-1,200.00", AmountParse(paise=-120000, marker=None)),
        ("+75.00", AmountParse(paise=7500, marker=None)),
        ("59 DR", AmountParse(paise=5900, marker="debit")),
        ("36 CR", AmountParse(paise=3600, marker="credit")),
        ("100 D", AmountParse(paise=10000, marker="debit")),
        ("200 C", AmountParse(paise=20000, marker="credit")),
        ("0", AmountParse(paise=0, marker=None)),
        ("0.00", AmountParse(paise=0, marker=None)),
        ("0.005", AmountParse(paise=1, marker=None)),  # round half-up
        ("0.004", AmountParse(paise=0, marker=None)),
        ("2.005", AmountParse(paise=201, marker=None)),
    ],
)
def test_parse_amount(raw, expected):
    assert parse_amount(raw) == expected
    assert parse_paise(raw) == expected.paise


@pytest.mark.parametrize("raw", [None, "", "   ", "₹", "abc", "12-13-2026", "NaN", "Infinity"])
def test_parse_amount_invalid(raw):
    assert parse_amount(raw) is None
    assert parse_paise(raw) is None


@pytest.mark.parametrize(
    "paise, expected",
    [
        (0, "₹0.00"),
        (25000, "₹250.00"),
        (12345678, "₹1,23,456.78"),
        (500, "₹5.00"),
        (-500, "-₹5.00"),
        (1234567890, "₹1,23,45,678.90"),
        (999, "₹9.99"),
    ],
)
def test_format_inr(paise, expected):
    assert format_inr(paise) == expected


@pytest.mark.parametrize(
    "fee_paise, expected",
    [
        (0, 0),
        (100, 18),
        (5900, 1062),  # ₹59.00 -> ₹10.62
        (1, 0),
        (5, 1),
        (3, 1),
        (2, 0),
        (555, 100),
        (12505, 2251),
        (3333, 600),
    ],
)
def test_gst_18(fee_paise, expected):
    assert gst_18(fee_paise) == expected


def test_total_with_gst():
    assert total_with_gst(10000) == 11800
    assert total_with_gst(0) == 0


def test_sum_paise():
    assert sum_paise([100, 200, 300]) == 600
    assert sum_paise([]) == 0
