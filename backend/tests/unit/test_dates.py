"""Unit tests for N01 date parsing."""

import pytest

from app.processing.normalizers.dates import parse_date


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("05/11/2026", "2026-11-05"),
        ("5/11/2026", "2026-11-05"),
        ("05/11/26", "2026-11-05"),
        ("05-11-2026", "2026-11-05"),
        ("5 Nov 2026", "2026-11-05"),
        ("5 Nov, 2026", "2026-11-05"),
        ("5 Nov, 26", "2026-11-05"),
        ("2026-11-05", "2026-11-05"),
        (45000, "2023-03-15"),          # Excel serial date
        ("45000", "2023-03-15"),        # serial as text
        (1, "1899-12-31"),
    ],
)
def test_parse_date_valid(raw, expected):
    assert parse_date(raw).isoformat() == expected


@pytest.mark.parametrize(
    "raw",
    [
        None,
        "",
        "   ",
        "31/02/2026",  # impossible calendar date
        "13/13/2026",
        "12-13-2026",
        "abc",
        0,
        -5,
        99999999,
    ],
)
def test_parse_date_invalid(raw):
    assert parse_date(raw) is None
