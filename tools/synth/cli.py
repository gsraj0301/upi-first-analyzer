"""Synthetic statement generator CLI.

Phase 0 stub: scenario registry only. The generator lands in Phase 1 and emits
synthetic-only fixtures (HDFC-shaped Excel, GPay-shaped structured rows, answer keys).
"""

from __future__ import annotations

import argparse
import sys

SCENARIOS: dict[str, str] = {
    "happy_exact_ref": "Same ref both sides, same-day, exact amount -> M1 exact",
    "late_settlement_1d": "Bank debit 1 day after UPI debit -> M1 within 2-day window",
    "late_settlement_2d": "Bank debit 2 days after UPI debit -> M1 within 2-day window",
    "fee_adjusted_match": "Bank amount = app amount + fee + 18% GST -> M2 fee_adjusted",
    "refund_pair": "Refund credit within 14 days -> M4 refund_pair",
    "failed_in_app": "GPay failed row with no bank row -> O01 open item",
    "pending_in_app": "GPay pending row with no bank row -> O02 pending",
    "other_linked_account": "GPay row linked to a non-uploaded account -> O03 open item",
    "fee_sms_gst": "HDFC SMS ALERT CHRG + GST pair -> F01/F10 fee finding",
    "fee_min_balance": "Minimum balance charge -> F02 finding",
    "fee_debit_card_annual": "Annual debit card fee -> F03 finding",
    "fee_suspected_unknown": "Unexplained bank charge -> suspected fee finding",
    "truncated_narration": "Bank narration truncated, no ref, unique match -> M5 suggested",
    "ambiguous_same_amount": "Two equal candidates -> no auto match, ambiguity reported",
    "batch_settlement": "One bank debit covers several app rows -> M3 suggested group",
    "duplicate_bank_row": "Duplicate-like bank row -> N validation warning",
    "broken_balance_row": "Statement balance chain breaks -> N warning, row kept",
    "wrapped_pdf_narration": "PDF narration wrapped across lines -> normalization",
    "password_pdf": "Encrypted PDF handling -> clear user-facing error",
    "mixed_channels_bank": "Bank has UPI + card + ATM + cash rows -> open items O04/O05",
    "gst_rounding": "18% GST half-up paise rounding -> exact GST expectation",
}


def render_scenarios() -> str:
    return "\n".join(f"{name}: {description}" for name, description in SCENARIOS.items())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m tools.synth.cli",
        description="Synthetic statement fixture generator (scenario registry).",
    )
    parser.add_argument("--list", action="store_true", help="list planned scenarios")
    parser.add_argument("--scenario", help="scenario id to generate")
    parser.add_argument("--out", help="output directory")
    parser.add_argument("--seed", type=int, default=42, help="deterministic RNG seed")
    args = parser.parse_args(argv)

    if args.list:
        print(render_scenarios())
        return 0

    if not args.scenario:
        parser.error("pass --list or --scenario <id>")

    if args.scenario not in SCENARIOS:
        print(f"unknown scenario: {args.scenario}", file=sys.stderr)
        return 2

    print(
        "synthetic generator not implemented yet (Phase 1); scenario registry is wired.",
        file=sys.stderr,
    )
    return 3


if __name__ == "__main__":
    raise SystemExit(main())
