"""Property tests for money helpers (no floats in analysis)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from app.analysis.money import format_inr, gst_18, parse_amount


@given(st.integers(min_value=-10**9, max_value=10**9))
@settings(max_examples=300, deadline=None)
def test_format_inr_roundtrip(paise: int) -> None:
    parsed = parse_amount(format_inr(paise))
    assert parsed is not None
    assert parsed.paise == paise


@given(st.integers(min_value=0, max_value=10**7))
@settings(max_examples=300, deadline=None)
def test_gst_18_bounds(fee_paise: int) -> None:
    g = gst_18(fee_paise)
    assert g >= 0
    # round_half_up(fee * 18 / 100) => abs(100*g - 18*fee) <= 50
    assert abs(100 * g - 18 * fee_paise) <= 50
    assert g <= fee_paise
