"""Synthetic scenario definitions for tools.synth (Phase 1).

All amounts are integer paise. Rows are 1-based ordinals within each side
(answer keys use 1-based ordinals; backend row_index is 0-based).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

OPENING_BALANCE_PAISE = 125_000_000  # ₹12,50,000.00
BASE_DATE = date(2026, 11, 5)
ACCOUNT_LAST4 = "7679"
BASE_REF = "412345678901"


def money(paise: int) -> str:
    return f"{paise // 100}.{paise % 100:02d}"


@dataclass
class BankRow:
    row: int
    date: date
    withdrawal: str | None
    deposit: str | None
    narration: str
    ref: str | None
    category: str


@dataclass
class UpiRow:
    row: int
    date: date
    time: str
    detail: str
    upi_ref: str | None
    bank_hint: str | None
    remark: str | None
    status: str = "SUCCESS"


@dataclass
class ScenarioSpec:
    scenario_id: str
    bank_rows: list[BankRow]
    upi_rows: list[UpiRow]
    checks: dict[str, list[dict]] = field(default_factory=dict)
    groups: list[dict] = field(default_factory=list)
    open_items: list[dict] = field(default_factory=list)
    fees: list[dict] = field(default_factory=list)
    categories: dict[str, str] = field(default_factory=dict)
    skip_rows: list[dict] = field(default_factory=list)
    expected_error: dict | None = None


def _upi_ref_row(ref: str | None) -> str | None:
    if ref is None:
        return None
    return f"UPI reference number: {ref}"


def base_dataset() -> tuple[list[BankRow], list[UpiRow], dict[str, str]]:
    """Baseline exact-ref pair used by every scenario (bank_row/upi_row 1)."""
    bank = [
        BankRow(
            row=1,
            date=BASE_DATE,
            withdrawal=money(25000),
            deposit=None,
            narration="UPI-SWIGGY-swiggy@okaxis-HDFC-412345678901-BREAKFAST",
            ref=BASE_REF,
            category="food_dining",
        )
    ]
    upi = [
        UpiRow(
            row=1,
            date=BASE_DATE,
            time="09:15",
            detail="Paid to SWIGGY ₹250.00",
            upi_ref=_upi_ref_row(BASE_REF),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for BREAKFAST with UPI Circle",
        )
    ]
    categories = {"bank:1": "food_dining", "upi:1": "food_dining"}
    return bank, upi, categories


def _expected_group(gtype, rule_id, status, bank_row, upi_row, amount_paise, **extra):
    g = {
        "type": gtype,
        "rule_id": rule_id,
        "status": status,
        "bank_row": bank_row,
        "upi_row": upi_row,
        "amount_paise": amount_paise,
    }
    g.update(extra)
    return g


def happy_exact_ref() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    groups = [_expected_group("exact", "M1", "auto", 1, 1, 25000)]
    return ScenarioSpec(
        scenario_id="happy_exact_ref",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def _next_ref(n: int) -> str:
    return f"4123456789{n:02d}"


def late_settlement_1d() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(49900),
            deposit=None,
            narration="UPI-ZOMATO-zomato@okhdfcbank-HDFC-412345678902-DINNER",
            ref=_next_ref(2),
            category="food_dining",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 5),
            time="20:00",
            detail="Paid to ZOMATO ₹499.00",
            upi_ref=_upi_ref_row(_next_ref(2)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for DINNER",
        )
    )
    categories.update({"bank:2": "food_dining", "upi:2": "food_dining"})
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 49900),
    ]
    return ScenarioSpec(
        scenario_id="late_settlement_1d",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def late_settlement_2d() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 7),
            withdrawal=money(12000),
            deposit=None,
            narration="UPI-UBER-uber@okaxis-HDFC-412345678903-CAB",
            ref=_next_ref(3),
            category="transport_fuel",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 5),
            time="18:30",
            detail="Paid to UBER ₹120.00",
            upi_ref=_upi_ref_row(_next_ref(3)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for CAB",
        )
    )
    categories.update({"bank:2": "transport_fuel", "upi:2": "transport_fuel"})
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 12000),
    ]
    return ScenarioSpec(
        scenario_id="late_settlement_2d",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def fee_adjusted_match() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(53100),
            deposit=None,
            narration="UPI-MERCHANT PAYMENTS-merchant@okaxis-HDFC-412345678905-SETTLEMENT",
            ref=_next_ref(5),
            category="other",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(5000),
            deposit=None,
            narration="PG CHRG",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=4,
            date=date(2026, 11, 6),
            withdrawal=money(900),
            deposit=None,
            narration="GST",
            ref=None,
            category="bank_fees",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="11:00",
            detail="Paid to MERCHANT PAYMENTS ₹590.00",
            upi_ref=_upi_ref_row(_next_ref(5)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for SETTLEMENT",
        )
    )
    categories.update(
        {"bank:2": "other", "upi:2": "other", "bank:3": "bank_fees", "bank:4": "bank_fees"}
    )
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group(
            "fee_adjusted",
            "M2",
            "auto",
            2,
            2,
            59000,
            bank_amount_paise=53100,
        ),
    ]
    fees = [
        {
            "bank_row": 3,
            "gst_bank_row": 4,
            "rule_id": "F10",
            "fee_type": "pg_settlement_fee",
            "fee_paise": 5000,
            "gst_paise": 900,
            "status": "confirmed",
        }
    ]
    return ScenarioSpec(
        scenario_id="fee_adjusted_match",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        fees=fees,
        categories=categories,
    )


def refund_pair() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(30000),
            deposit=None,
            narration="UPI-AMAZON-amazon@okaxis-HDFC-412345678906-PURCHASE",
            ref=_next_ref(6),
            category="shopping",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 8),
            withdrawal=None,
            deposit=money(30000),
            narration="UPI-AMAZON-amazon@okaxis-HDFC-412345678906-REFUND",
            ref=_next_ref(6),
            category="refunds",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="12:00",
            detail="Paid to AMAZON ₹300.00",
            upi_ref=_upi_ref_row(_next_ref(6)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for PURCHASE",
        )
    )
    upi.append(
        UpiRow(
            row=3,
            date=date(2026, 11, 8),
            time="10:00",
            detail="Received from AMAZON ₹300.00",
            upi_ref=_upi_ref_row(_next_ref(6)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Refund",
        )
    )
    categories.update(
        {
            "bank:2": "shopping",
            "upi:2": "shopping",
            "bank:3": "refunds",
            "upi:3": "refunds",
        }
    )
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 30000),
        _expected_group("refund", "M4", "auto", 3, 3, 30000),
    ]
    return ScenarioSpec(
        scenario_id="refund_pair",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def failed_in_app() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="14:00",
            detail="Paid to BROKEN SHOP ₹150.00",
            upi_ref=_upi_ref_row(_next_ref(7)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
            status="FAILED",
        )
    )
    categories.update({"upi:2": "other"})
    open_items = [{"side": "upi", "row": 2, "reason_code": "O01"}]
    return ScenarioSpec(
        scenario_id="failed_in_app",
        bank_rows=bank,
        upi_rows=upi,
        open_items=open_items,
        categories=categories,
    )


def pending_in_app() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="14:05",
            detail="Paid to WAITING SHOP ₹200.00",
            upi_ref=_upi_ref_row(_next_ref(8)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
            status="PENDING",
        )
    )
    categories.update({"upi:2": "other"})
    open_items = [{"side": "upi", "row": 2, "reason_code": "O02"}]
    return ScenarioSpec(
        scenario_id="pending_in_app",
        bank_rows=bank,
        upi_rows=upi,
        open_items=open_items,
        categories=categories,
    )


def other_linked_account() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="14:10",
            detail="Paid to EXTERNAL MERCHANT ₹99.00",
            upi_ref=_upi_ref_row(_next_ref(9)),
            bank_hint="Paid by Bank of India 0785",
            remark="",
        )
    )
    upi.append(
        UpiRow(
            row=3,
            date=date(2026, 11, 6),
            time="14:15",
            detail="Paid to CARD SHOP ₹49.00",
            upi_ref=_upi_ref_row(_next_ref(10)),
            bank_hint="Paid by State Bank of India XX84 | RuPay credit card",
            remark="",
        )
    )
    categories.update({"upi:2": "other", "upi:3": "other"})
    open_items = [
        {"side": "upi", "row": 2, "reason_code": "O03"},
        {"side": "upi", "row": 3, "reason_code": "O03"},
    ]
    return ScenarioSpec(
        scenario_id="other_linked_account",
        bank_rows=bank,
        upi_rows=upi,
        open_items=open_items,
        categories=categories,
    )


def fee_sms_gst() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(5900),
            deposit=None,
            narration="SMS ALERT CHRG",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(1062),
            deposit=None,
            narration="GST",
            ref=None,
            category="bank_fees",
        )
    )
    categories.update({"bank:2": "bank_fees", "bank:3": "bank_fees"})
    fees = [
        {
            "bank_row": 2,
            "gst_bank_row": 3,
            "rule_id": "F10",
            "fee_type": "sms_alert_charge",
            "fee_paise": 5900,
            "gst_paise": 1062,
            "status": "confirmed",
        }
    ]
    return ScenarioSpec(
        scenario_id="fee_sms_gst",
        bank_rows=bank,
        upi_rows=upi,
        fees=fees,
        categories=categories,
    )


def fee_min_balance() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(50000),
            deposit=None,
            narration="MIN BAL PENALTY",
            ref=None,
            category="bank_fees",
        )
    )
    categories.update({"bank:2": "bank_fees"})
    fees = [
        {
            "bank_row": 2,
            "rule_id": "F02",
            "fee_type": "min_balance_penalty",
            "fee_paise": 50000,
            "status": "confirmed",
        }
    ]
    return ScenarioSpec(
        scenario_id="fee_min_balance",
        bank_rows=bank,
        upi_rows=upi,
        fees=fees,
        categories=categories,
    )


def fee_debit_card_annual() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(20000),
            deposit=None,
            narration="DEBIT CARD ANNUAL FEE",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(3600),
            deposit=None,
            narration="GST",
            ref=None,
            category="bank_fees",
        )
    )
    categories.update({"bank:2": "bank_fees", "bank:3": "bank_fees"})
    fees = [
        {
            "bank_row": 2,
            "gst_bank_row": 3,
            "rule_id": "F10",
            "fee_type": "debit_card_fee",
            "fee_paise": 20000,
            "gst_paise": 3600,
            "status": "confirmed",
        }
    ]
    return ScenarioSpec(
        scenario_id="fee_debit_card_annual",
        bank_rows=bank,
        upi_rows=upi,
        fees=fees,
        categories=categories,
    )


def fee_suspected_unknown() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(1500),
            deposit=None,
            narration="RANDOM CHARGE",
            ref=None,
            category="bank_fees",
        )
    )
    categories.update({"bank:2": "bank_fees"})
    fees = [
        {
            "bank_row": 2,
            "rule_id": "F11",
            "fee_type": "suspected_charge",
            "fee_paise": 1500,
            "status": "suspected",
        }
    ]
    return ScenarioSpec(
        scenario_id="fee_suspected_unknown",
        bank_rows=bank,
        upi_rows=upi,
        fees=fees,
        categories=categories,
    )


def truncated_narration() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(34900),
            deposit=None,
            narration="UPI-BIGBAZ-bigbazaar@okaxis-HDFC-412345678910-GROCER",
            ref="412345678910",
            category="groceries",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="15:00",
            detail="Paid to BIGBAZAAR ₹349.00",
            upi_ref=_upi_ref_row("412345678910"),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for GROCERIES",
        )
    )
    categories.update({"bank:2": "groceries", "upi:2": "groceries"})
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 34900),
    ]
    return ScenarioSpec(
        scenario_id="truncated_narration",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def ambiguous_same_amount() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(77700),
            deposit=None,
            narration="UPI-ALPHA STORE-alpha@okaxis-HDFC-****-SHOP",
            ref="****1234",
            category="other",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(77700),
            deposit=None,
            narration="UPI-ALPHA STORES-alpha@okaxis-HDFC-****-SHOP",
            ref="****1234",
            category="other",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="16:00",
            detail="Paid to ALPHA STORE ₹777.00",
            upi_ref=None,
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
        )
    )
    upi.append(
        UpiRow(
            row=3,
            date=date(2026, 11, 6),
            time="16:05",
            detail="Paid to ALPHA STOR ₹777.00",
            upi_ref=None,
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
        )
    )
    categories.update({"bank:2": "other", "bank:3": "other", "upi:2": "other", "upi:3": "other"})
    checks = {
        "bank": [
            {"row": 2, "rule_id": "N06", "code": "ref_masked", "severity": "warn"},
            {"row": 3, "rule_id": "N06", "code": "ref_masked", "severity": "warn"},
        ],
        "upi": [
            {"row": 2, "rule_id": "N06", "code": "ref_missing", "severity": "warn"},
            {"row": 3, "rule_id": "N06", "code": "ref_missing", "severity": "warn"},
        ],
    }
    open_items = [
        {"side": "bank", "row": 2, "reason_code": "O08"},
        {"side": "bank", "row": 3, "reason_code": "O08"},
        {"side": "upi", "row": 2, "reason_code": "O08"},
        {"side": "upi", "row": 3, "reason_code": "O08"},
    ]
    return ScenarioSpec(
        scenario_id="ambiguous_same_amount",
        bank_rows=bank,
        upi_rows=upi,
        checks=checks,
        open_items=open_items,
        categories=categories,
    )


def batch_settlement() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 7),
            withdrawal=None,
            deposit=money(100000),
            narration="SETTLEMENT-PAYOUT-AGGREGATOR",
            ref=None,
            category="other",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="09:00",
            detail="Received from CUSTOMER A ₹600.00",
            upi_ref=_upi_ref_row(_next_ref(11)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
        )
    )
    upi.append(
        UpiRow(
            row=3,
            date=date(2026, 11, 6),
            time="09:05",
            detail="Received from CUSTOMER B ₹400.00",
            upi_ref=_upi_ref_row(_next_ref(12)),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="",
        )
    )
    categories.update({"bank:2": "other", "upi:2": "other", "upi:3": "other"})
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("batch", "M3", "suggested", 2, None, 100000, upi_rows=[2, 3]),
    ]
    return ScenarioSpec(
        scenario_id="batch_settlement",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def duplicate_bank_row() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(18000),
            deposit=None,
            narration="UPI-DMART-dmart@okaxis-HDFC-412345678913-GROCERY",
            ref="412345678913",
            category="groceries",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(18000),
            deposit=None,
            narration="UPI-DMART-dmart@okaxis-HDFC-412345678913-GROCERY",
            ref="412345678913",
            category="groceries",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="17:00",
            detail="Paid to DMART ₹180.00",
            upi_ref=_upi_ref_row("412345678913"),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for GROCERY",
        )
    )
    categories.update(
        {"bank:2": "groceries", "bank:3": "groceries", "upi:2": "groceries"}
    )
    checks = {
        "bank": [
            {"row": 3, "rule_id": "V03", "code": "duplicate_row", "severity": "warn"}
        ]
    }
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 18000),
    ]
    return ScenarioSpec(
        scenario_id="duplicate_bank_row",
        bank_rows=bank,
        upi_rows=upi,
        checks=checks,
        groups=groups,
        categories=categories,
        skip_rows=[{"side": "bank", "row": 3}],
    )


def broken_balance_row() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(12000),
            deposit=None,
            narration="UPI-CAFE-cafe@okaxis-HDFC-412345678914-SNACKS",
            ref="412345678914",
            category="food_dining",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="17:30",
            detail="Paid to CAFE ₹120.00",
            upi_ref=_upi_ref_row("412345678914"),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for SNACKS",
        )
    )
    categories.update({"bank:2": "food_dining", "upi:2": "food_dining"})
    checks = {
        "bank": [
            {"row": 2, "rule_id": "V04", "code": "balance_mismatch", "severity": "error"}
        ]
    }
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 12000),
    ]
    return ScenarioSpec(
        scenario_id="broken_balance_row",
        bank_rows=bank,
        upi_rows=upi,
        checks=checks,
        groups=groups,
        categories=categories,
    )


def wrapped_pdf_narration() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(27500),
            deposit=None,
            narration="UPI-APOLLO PHARMACY-apollo@okaxis-HDFC-412345678915-MEDICAL",
            ref="412345678915",
            category="health",
        )
    )
    upi.append(
        UpiRow(
            row=2,
            date=date(2026, 11, 6),
            time="18:00",
            detail="Paid to APOLLO PHARMACY ₹275.00",
            upi_ref=_upi_ref_row("412345678915"),
            bank_hint=f"Paid by HDFC Bank {ACCOUNT_LAST4}",
            remark="Paid for MEDICAL\nwith UPI Circle",
        )
    )
    categories.update({"bank:2": "health", "upi:2": "health"})
    groups = [
        _expected_group("exact", "M1", "auto", 1, 1, 25000),
        _expected_group("exact", "M1", "auto", 2, 2, 27500),
    ]
    return ScenarioSpec(
        scenario_id="wrapped_pdf_narration",
        bank_rows=bank,
        upi_rows=upi,
        groups=groups,
        categories=categories,
    )


def password_pdf() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    upi.clear()
    categories = {"bank:1": "food_dining"}
    return ScenarioSpec(
        scenario_id="password_pdf",
        bank_rows=bank,
        upi_rows=upi,
        groups=[_expected_group("exact", "M1", "auto", 1, 1, 25000)],
        categories=categories,
        expected_error={"stage": "upi_extract", "code": "pdf_password_required"},
    )


def mixed_channels_bank() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(100000),
            deposit=None,
            narration="NEFT DR-HDFC0001234-ACME LIMITED-UTR2611051234567890123",
            ref="UTR2611051234567890123",
            category="other",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=None,
            deposit=money(200000),
            narration="IMPS CR-9876543210-ACME LIMITED-UTR2611059876543210987",
            ref="UTR2611059876543210987",
            category="other",
        )
    )
    bank.append(
        BankRow(
            row=4,
            date=date(2026, 11, 6),
            withdrawal=money(50000),
            deposit=None,
            narration="POS 123456 DOMINOS",
            ref=None,
            category="food_dining",
        )
    )
    bank.append(
        BankRow(
            row=5,
            date=date(2026, 11, 6),
            withdrawal=money(150000),
            deposit=None,
            narration="ACH DR-UTIB0000123-LIC",
            ref=None,
            category="other",
        )
    )
    bank.append(
        BankRow(
            row=6,
            date=date(2026, 11, 6),
            withdrawal=money(250000),
            deposit=None,
            narration="IB BILLPAY-AIRTEL",
            ref=None,
            category="bills_utilities",
        )
    )
    categories.update(
        {
            "bank:2": "other",
            "bank:3": "other",
            "bank:4": "food_dining",
            "bank:5": "other",
            "bank:6": "bills_utilities",
        }
    )
    open_items = [
        {"side": "bank", "row": 2, "reason_code": "O05"},
        {"side": "bank", "row": 3, "reason_code": "O05"},
        {"side": "bank", "row": 4, "reason_code": "O05"},
        {"side": "bank", "row": 5, "reason_code": "O05"},
        {"side": "bank", "row": 6, "reason_code": "O05"},
    ]
    return ScenarioSpec(
        scenario_id="mixed_channels_bank",
        bank_rows=bank,
        upi_rows=upi,
        open_items=open_items,
        categories=categories,
    )


def gst_rounding() -> ScenarioSpec:
    bank, upi, categories = base_dataset()
    bank.append(
        BankRow(
            row=2,
            date=date(2026, 11, 6),
            withdrawal=money(3333),
            deposit=None,
            narration="SMS ALERT CHRG",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=3,
            date=date(2026, 11, 6),
            withdrawal=money(600),
            deposit=None,
            narration="GST",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=4,
            date=date(2026, 11, 6),
            withdrawal=money(12505),
            deposit=None,
            narration="DEBIT CARD FEE",
            ref=None,
            category="bank_fees",
        )
    )
    bank.append(
        BankRow(
            row=5,
            date=date(2026, 11, 6),
            withdrawal=money(2251),
            deposit=None,
            narration="GST",
            ref=None,
            category="bank_fees",
        )
    )
    categories.update(
        {"bank:2": "bank_fees", "bank:3": "bank_fees", "bank:4": "bank_fees", "bank:5": "bank_fees"}
    )
    fees = [
        {
            "bank_row": 2,
            "gst_bank_row": 3,
            "rule_id": "F10",
            "fee_type": "sms_alert_charge",
            "fee_paise": 3333,
            "gst_paise": 600,
            "status": "confirmed",
        },
        {
            "bank_row": 4,
            "gst_bank_row": 5,
            "rule_id": "F10",
            "fee_type": "debit_card_fee",
            "fee_paise": 12505,
            "gst_paise": 2251,
            "status": "confirmed",
        },
    ]
    return ScenarioSpec(
        scenario_id="gst_rounding",
        bank_rows=bank,
        upi_rows=upi,
        fees=fees,
        categories=categories,
    )


SCENARIOS: dict[str, callable] = {
    "happy_exact_ref": happy_exact_ref,
    "late_settlement_1d": late_settlement_1d,
    "late_settlement_2d": late_settlement_2d,
    "fee_adjusted_match": fee_adjusted_match,
    "refund_pair": refund_pair,
    "failed_in_app": failed_in_app,
    "pending_in_app": pending_in_app,
    "other_linked_account": other_linked_account,
    "fee_sms_gst": fee_sms_gst,
    "fee_min_balance": fee_min_balance,
    "fee_debit_card_annual": fee_debit_card_annual,
    "fee_suspected_unknown": fee_suspected_unknown,
    "truncated_narration": truncated_narration,
    "ambiguous_same_amount": ambiguous_same_amount,
    "batch_settlement": batch_settlement,
    "duplicate_bank_row": duplicate_bank_row,
    "broken_balance_row": broken_balance_row,
    "wrapped_pdf_narration": wrapped_pdf_narration,
    "password_pdf": password_pdf,
    "mixed_channels_bank": mixed_channels_bank,
    "gst_rounding": gst_rounding,
}

__all__ = ["SCENARIOS", "ScenarioSpec", "BankRow", "UpiRow"]
