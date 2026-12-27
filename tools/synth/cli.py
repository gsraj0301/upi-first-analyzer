"""Synthetic statement fixture generator CLI (Phase 1).

Deterministic generator for HDFC-shaped Excel/CSV and GPay-shaped structured
rows plus answer_key.json ground truth. Real statement data is never used.

`--list` intentionally works without third-party dependencies (stdlib only);
generator/writer imports are deferred until a generation command is used.
"""

from __future__ import annotations

import argparse
import sys

from tools.synth.scenarios import SCENARIOS


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m tools.synth.cli",
        description="Synthetic statement fixture generator (Phase 1).",
    )
    parser.add_argument("--list", action="store_true", help="list scenario IDs")
    parser.add_argument("--all", action="store_true", help="generate all scenarios and layouts")
    parser.add_argument("--scenario", help="scenario ID to generate")
    parser.add_argument(
        "--layouts-only",
        action="store_true",
        help="generate layout-variation fixtures only",
    )
    parser.add_argument(
        "--pdf-fixtures",
        action="store_true",
        help="generate PDF fixtures (bank.pdf/upi.pdf) for all scenarios only",
    )
    parser.add_argument("--out", help="output directory")
    parser.add_argument("--seed", type=int, default=42, help="deterministic seed")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.list:
        for sid in sorted(SCENARIOS):
            print(sid)
        return 0

    if args.scenario is not None:
        if args.scenario not in SCENARIOS:
            print(f"unknown scenario: {args.scenario}", file=sys.stderr)
            return 2
        if not args.out:
            parser.error("--scenario requires --out")
        from tools.synth.generator import generate_scenario

        generate_scenario(args.scenario, args.seed, args.out)
        return 0

    if args.layouts_only:
        if not args.out:
            parser.error("--layouts-only requires --out")
        from tools.synth.generator import write_layout_variants

        write_layout_variants(args.out)
        return 0

    if args.pdf_fixtures:
        if not args.out:
            parser.error("--pdf-fixtures requires --out")
        from tools.synth.pdf_writers import write_pdf_fixtures

        write_pdf_fixtures(args.out)
        return 0

    if not args.out:
        parser.error("--all requires --out")
    from tools.synth.generator import generate_all

    generate_all(args.out, args.seed)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
