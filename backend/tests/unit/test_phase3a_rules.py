"""Focused Phase 3a rule tests: fees, categories, matching, open items."""

from __future__ import annotations

from datetime import date, timedelta

from app.analysis.categories import assign_categories
from app.analysis.engine import reconcile
from app.analysis.fees import detect_fees, gst_18
from app.analysis.matching.helpers import (
    direction_compatible,
    full_ref_equal,
    normalize_ref,
)
from app.analysis.models import AnalysisConfig, AnalysisTxn, UserRule
from app.analysis.open_items import classify_remaining, pair_open_info, prepartition_reason

DAY = date(2026, 1, 10)


def bank_txn(txn_id: str, day_offset: int = 0, **overrides) -> AnalysisTxn:
    values = {
        "id": txn_id,
        "side": "bank",
        "txn_date": DAY + timedelta(days=day_offset),
        "direction": "debit",
        "amount_paise": 10000,
        "narration_raw": "UPI/123456789012/Payment",
        "channel": "UPI",
    }
    values.update(overrides)
    return AnalysisTxn(**values)


def upi_txn(txn_id: str, day_offset: int = 0, **overrides) -> AnalysisTxn:
    values = {
        "id": txn_id,
        "side": "upi",
        "txn_date": DAY + timedelta(days=day_offset),
        "direction": "debit",
        "amount_paise": 10000,
        "narration_raw": "Paid to SWIGGY",
        "channel": "UPI",
        "counterparty": "Swiggy",
        "txn_type": "payment",
    }
    values.update(overrides)
    return AnalysisTxn(**values)


def test_gst_18_rounds_half_up_in_integer_paise():
    assert gst_18(5900) == 1062
    assert gst_18(10000) == 1800
    assert gst_18(3025) == 545


def test_fee_detection_f10_pairs_gst_with_tolerance():
    fee = bank_txn(
        "b-fee",
        amount_paise=10000,
        narration_raw="SMS ALERT CHRG JAN",
        channel="OTHER",
    )
    gst = bank_txn(
        "b-gst",
        amount_paise=1801,
        narration_raw="GST CHRG JAN",
        channel="OTHER",
    )
    detection = detect_fees([gst, fee])
    assert len(detection.findings) == 1
    finding = detection.findings[0]
    assert finding.rule_id == "F10"
    assert finding.fee_type == "sms_alert_charge"
    assert finding.detected_amount_paise == 10000
    assert finding.expected_gst_paise == 1800
    assert finding.linked_transaction_id == "b-gst"
    assert finding.status == "confirmed"
    assert detection.fee_flags == {
        "b-fee": "sms_alert_charge",
        "b-gst": "gst_on_fee",
    }


def test_fee_detection_marks_gst_outside_tolerance_suspected():
    fee = bank_txn(
        "b-fee",
        amount_paise=10000,
        narration_raw="SMS ALERT CHRG",
        channel="OTHER",
    )
    gst = bank_txn(
        "b-gst",
        amount_paise=1802,
        narration_raw="GST CHRG",
        channel="OTHER",
    )
    finding = detect_fees([fee, gst]).findings[0]
    assert finding.rule_id == "F10"
    assert finding.status == "suspected"


def test_fee_detection_without_gst_reports_expected_gst():
    fee = bank_txn(
        "b-fee",
        amount_paise=10000,
        narration_raw="SMS ALERT CHRG",
        channel="OTHER",
    )
    finding = detect_fees([fee]).findings[0]
    assert finding.rule_id == "F01"
    assert finding.linked_transaction_id is None
    assert finding.expected_gst_paise == 1800
    assert finding.status == "confirmed"


def test_fee_detection_explicit_unpaired_gst_and_f11_suspected_charge():
    gst = bank_txn(
        "b-gst",
        amount_paise=1800,
        narration_raw="GST CHRG",
        channel="OTHER",
    )
    vague = bank_txn(
        "b-vague",
        amount_paise=5000,
        narration_raw="LATE FEE DEBIT",
        channel="OTHER",
    )
    detection = detect_fees([vague, gst])
    by_id = {finding.transaction_id: finding for finding in detection.findings}
    assert by_id["b-gst"].rule_id == "F09"
    assert by_id["b-gst"].status == "suspected"
    assert by_id["b-vague"].rule_id == "F11"
    assert by_id["b-vague"].fee_type == "suspected_charge"
    assert detection.fee_flags["b-vague"] == "suspected_charge"


def test_fee_guard_skips_upi_vpa_full_ref_and_long_reference_narrations():
    cases = [
        bank_txn("a", narration_raw="SMS ALERT CHRG", channel="UPI"),
        bank_txn("b", narration_raw="SMS ALERT CHRG user@okaxis", channel="OTHER"),
        bank_txn(
            "c",
            narration_raw="SMS ALERT CHRG",
            channel="OTHER",
            ref_quality="full",
            ref_id="123456789012",
        ),
        bank_txn(
            "d",
            narration_raw="SMS ALERT CHRG 123456789012",
            channel="OTHER",
        ),
    ]
    assert detect_fees(cases).findings == ()


def test_m2_fee_adjusted_full_ref_match_is_auto():
    upi = upi_txn(
        "u-main",
        amount_paise=100000,
        ref_quality="full",
        ref_id="123456789012",
    )
    bank = bank_txn(
        "b-main",
        amount_paise=88200,
        ref_quality="full",
        ref_id="123456789012",
    )
    fee = bank_txn(
        "b-fee",
        amount_paise=10000,
        narration_raw="SMS ALERT CHRG",
        channel="OTHER",
    )
    gst = bank_txn(
        "b-gst",
        amount_paise=1800,
        narration_raw="GST CHRG",
        channel="OTHER",
    )
    result = reconcile([bank, fee, gst], [upi], AnalysisConfig())
    groups = [group for group in result.groups if group.type == "fee_adjusted"]
    assert len(groups) == 1
    group = groups[0]
    assert group.rule_id == "M2"
    assert group.status == "auto"
    assert group.calc["fee_paise"] == 10000
    assert group.calc["gst_paise"] == 1800
    assert group.calc["full_ref_match"] is True
    assert len(group.members) == 2
    assert len(group.evidence) == 4
    assert result.stats["fee_finding_count"] == 1


def test_m5_fuzzy_match_is_suggested_and_ambiguous_duplicates_are_open_o08():
    bank = bank_txn(
        "b1",
        amount_paise=50000,
        counterparty="Swiggy India Pvt Ltd",
        ref_quality="partial",
        ref_id="XXXX1234",
    )
    upi = upi_txn("u1", amount_paise=50000, counterparty="SWIGGY")
    result = reconcile([bank], [upi], AnalysisConfig())
    likely = [group for group in result.groups if group.type == "likely"]
    assert len(likely) == 1
    assert likely[0].rule_id == "M5"
    assert likely[0].status == "suggested"
    assert 85 <= likely[0].score <= 92

    bank2 = bank_txn(
        "b2",
        amount_paise=60000,
        counterparty="Swiggy",
        ref_quality="partial",
        ref_id="XXXX5678",
    )
    upi2 = upi_txn("u2", amount_paise=60000, counterparty="Swiggy")
    upi3 = upi_txn("u3", amount_paise=60000, counterparty="Swiggy")
    ambiguous = reconcile([bank2], [upi2, upi3], AnalysisConfig())
    assert all(group.type == "open" for group in ambiguous.groups)
    assert {group.reason_code for group in ambiguous.groups} == {"O08"}
    assert len(ambiguous.groups) == 3
    assert all(group.calc["ambiguous_candidate_ids"] for group in ambiguous.groups)


def test_refund_window_and_reference_helpers():
    assert normalize_ref("000012345") == "12345"
    assert normalize_ref("abc") is None
    assert full_ref_equal(
        bank_txn("b", ref_quality="full", ref_id="000123456"),
        upi_txn("u", ref_quality="full", ref_id="123456"),
    )
    assert not full_ref_equal(
        bank_txn("b", ref_quality="partial", ref_id="123456"),
        upi_txn("u", ref_quality="full", ref_id="123456"),
    )
    assert direction_compatible(
        bank_txn("b", direction="credit"),
        upi_txn("u", direction="debit", txn_type="refund"),
    )


def test_m4_refund_with_original_and_after_refund_window():
    original_bank = bank_txn(
        "b-orig",
        amount_paise=50000,
        narration_raw="UPI/SWIGGY/1",
        ref_quality="full",
        ref_id="111122223333",
        counterparty="Swiggy",
    )
    original_upi = upi_txn(
        "u-orig",
        amount_paise=50000,
        ref_quality="full",
        ref_id="111122223333",
        narration_raw="Paid SWIGGY",
    )
    refund_bank = bank_txn(
        "b-ref",
        day_offset=3,
        direction="credit",
        amount_paise=50000,
        narration_raw="UPI REFUND SWIGGY",
        ref_quality="partial",
        counterparty="Swiggy",
    )
    refund_upi = upi_txn(
        "u-ref",
        day_offset=3,
        direction="credit",
        amount_paise=50000,
        narration_raw="Refund from SWIGGY",
        ref_quality="partial",
        counterparty="Swiggy",
        txn_type="refund",
    )
    result = reconcile(
        [original_bank, refund_bank],
        [original_upi, refund_upi],
        AnalysisConfig(window_days=2, refund_window_days=14),
    )
    refund_groups = [group for group in result.groups if group.type == "refund"]
    assert len(refund_groups) == 1
    assert refund_groups[0].rule_id == "M4"
    assert refund_groups[0].calc["original_group_rule"] == "M1"
    assert refund_groups[0].status == "suggested"

    late_bank = bank_txn(
        "b-late",
        day_offset=5,
        direction="credit",
        amount_paise=50000,
        counterparty="Swiggy",
        narration_raw="REFUND SWIGGY",
    )
    late_upi = upi_txn(
        "u-late",
        day_offset=8,
        direction="credit",
        amount_paise=50000,
        narration_raw="Refund SWIGGY",
        txn_type="refund",
    )
    late = reconcile(
        [original_bank, late_bank],
        [original_upi, late_upi],
        AnalysisConfig(window_days=2, refund_window_days=2),
    )
    assert [group for group in late.groups if group.type == "refund"] == []
    assert any(group.reason_code == "O07" for group in late.groups)


def test_categories_precedence_and_rule_seeds():
    txns = [
        bank_txn(
            "user-override",
            narration_raw="SWIGGY ORDER",
            channel="UPI",
            category_source="user",
            category_id="other",
            category_rule="U-keep",
        ),
        bank_txn("fee", narration_raw="SMS ALERT CHRG", channel="OTHER"),
        upi_txn("refund-type", txn_type="refund", narration_raw="SWIGGY"),
        upi_txn("refund-token", narration_raw="AMAZON REFUND"),
        upi_txn(
            "salary",
            direction="credit",
            txn_type="other",
            counterparty="ACME",
            narration_raw="NEFT CR SALARY",
        ),
        bank_txn("atm", channel="ATM", narration_raw="ATM WDL"),
        upi_txn(
            "user-rule",
            counterparty="XYZ Store",
            narration_raw="Payment to XYZ",
        ),
        upi_txn(
            "system",
            counterparty="Flipkart Internet",
            narration_raw="Payment to Flipkart",
        ),
        upi_txn("p2p", counterparty="Rahul Sharma", narration_raw="Paid Rahul"),
        upi_txn(
            "business",
            counterparty="Acme Technologies",
            narration_raw="Paid Acme",
        ),
        upi_txn(
            "credit-p2p",
            direction="credit",
            counterparty="Rahul Sharma",
            narration_raw="Received from Rahul",
        ),
    ]
    rules = (UserRule("r1", "counterparty", "xyz", "shopping"),)
    result = assign_categories(txns, {"fee": "sms_alert_charge"}, rules)
    assert result["user-override"].category_id == "other"
    assert result["user-override"].category_rule == "U-keep"
    assert result["fee"].category_id == "bank_fees"
    assert result["fee"].category_rule == "FEE-PRECEDENCE"
    assert result["refund-type"].category_id == "refunds"
    assert result["refund-type"].category_rule == "REFUND-TYPE"
    assert result["refund-token"].category_id == "refunds"
    assert result["refund-token"].category_rule == "REFUND-TOKEN"
    assert result["salary"].category_id == "income_salary"
    assert "salary" in (result["salary"].category_rule or "")
    assert result["atm"].category_id == "cash_atm"
    assert result["user-rule"].category_id == "shopping"
    assert result["user-rule"].category_source == "user"
    assert result["user-rule"].category_rule == "U-r1"
    assert result["system"].category_id == "shopping"
    assert "C-" in (result["system"].category_rule or "")
    assert "flipkart" in (result["system"].category_rule or "")
    assert result["p2p"].category_id == "transfers_people"
    assert result["p2p"].category_rule == "UPI-P2P-DEFAULT"
    assert result["business"].category_id == "other"
    assert result["credit-p2p"].category_id == "other"


def test_prepartition_and_open_classification():
    failed = upi_txn("u-failed", app_status="failed")
    pending = upi_txn("u-pending", app_status="pending")
    other_account = upi_txn("u-other", linked_account_hint="bank:icici:1111")
    same_account = upi_txn("u-same", linked_account_hint="bank:hdfc:7679")
    hint = "bank:hdfc:7679"
    assert prepartition_reason(failed, bank_account_hint=hint)[0] == "O01"
    assert prepartition_reason(pending, bank_account_hint=hint)[0] == "O02"
    assert prepartition_reason(other_account, bank_account_hint=hint)[0] == "O03"
    assert prepartition_reason(same_account, bank_account_hint=hint) is None

    assert classify_remaining(
        upi_txn("u1"),
        is_fee=False,
        ambiguous_ids=None,
        pair_info=None,
        window_days=2,
    )[0] == "O09"
    assert classify_remaining(
        bank_txn("b-neft", channel="NEFT"),
        is_fee=False,
        ambiguous_ids=None,
        pair_info=None,
        window_days=2,
    )[0] == "O05"
    assert classify_remaining(
        bank_txn("b-upi"),
        is_fee=False,
        ambiguous_ids=None,
        pair_info=None,
        window_days=2,
    )[0] == "O10"
    assert classify_remaining(
        bank_txn("b-fee", narration_raw="SMS ALERT CHRG", channel="OTHER"),
        is_fee=True,
        ambiguous_ids=None,
        pair_info=None,
        window_days=2,
    ) is None
    bank_a = bank_txn("b-a", amount_paise=5000, ref_quality="full", ref_id="999900001111")
    upi_a = upi_txn("u-a", amount_paise=6000, ref_quality="full", ref_id="999900001111")
    info = pair_open_info(bank_a, upi_a, "O06", 2)
    assert classify_remaining(
        bank_a,
        is_fee=False,
        ambiguous_ids=None,
        pair_info=info,
        window_days=2,
    )[0] == "O06"
    ambiguous = classify_remaining(
        bank_a,
        is_fee=False,
        ambiguous_ids=["u-b", "u-a"],
        pair_info=info,
        window_days=2,
    )
    assert ambiguous[0] == "O08"
    assert ambiguous[2]["ambiguous_candidate_ids"] == ["u-a", "u-b"]
