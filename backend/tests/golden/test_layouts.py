"""Golden tests over committed layout-variation fixtures."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from tools.synth.generator import LAYOUT_VARIANTS, write_layout_variants

from app.processing.pipeline import process_bank_document
from app.schemas.common import RowStatus

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "layouts"
BANK_FORMATS = ("xls", "xlsx", "csv")


def _parse_period(text: str) -> tuple[date, date]:
    start, end = text.split(" to ")
    return date.fromisoformat(start), date.fromisoformat(end)


def _check_triples(doc) -> list[tuple[int, str, str, str]]:
    return sorted(
        (r.row_index, c.rule_id, c.code, c.severity.value)
        for r in doc.rows
        for c in r.checks
    )


def test_all_layout_variants_committed():
    assert sorted(p.name for p in FIXTURES.iterdir() if p.is_dir()) == sorted(
        LAYOUT_VARIANTS
    )
    for name in LAYOUT_VARIANTS:
        folder = FIXTURES / name
        assert (folder / "expected.json").is_file()
        formats = [fmt for fmt in BANK_FORMATS if (folder / f"bank.{fmt}").is_file()]
        assert formats, name
        if name == "multi_sheet":
            assert formats == ["xlsx", "csv"]
        else:
            assert formats == ["xls", "xlsx", "csv"], name


def test_layouts_match_expected_rows():
    for name in LAYOUT_VARIANTS:
        folder = FIXTURES / name
        expected = json.loads((folder / "expected.json").read_text())
        formats = [fmt for fmt in BANK_FORMATS if (folder / f"bank.{fmt}").is_file()]
        docs = []
        for fmt in formats:
            path = folder / f"bank.{fmt}"
            doc = process_bank_document(path.read_bytes(), path.name)
            docs.append(doc)
            _assert_expected(doc, expected, name, fmt)

        if name == "no_opening_balance":
            assert docs[0].meta.statement.opening_balance_paise is None
        else:
            assert docs[0].meta.statement.opening_balance_paise is not None
        for other in docs[1:]:
            assert other.meta.statement == docs[0].meta.statement, name
            assert [r.txn for r in other.rows] == [r.txn for r in docs[0].rows], name

        if name == "date_formats":
            assert [r.txn.txn_date for r in docs[0].rows] == [
                date(2026, 11, day) for day in range(5, 11)
            ]
        if name == "masked_refs":
            assert all(r.status == RowStatus.flagged for r in docs[0].rows)
            assert docs[0].rows[0].txn.ref_quality.value == "masked"


def _assert_expected(doc, expected: dict, name: str, fmt: str) -> None:
    where = f"{name}/{fmt}"

    meta = expected.get("metadata", {})
    if "account_masked" in meta:
        assert doc.meta.statement.account_masked == meta["account_masked"], where
    if "period" in meta:
        start, end = _parse_period(meta["period"])
        assert doc.meta.statement.period_start == start, where
        assert doc.meta.statement.period_end == end, where

    rows = expected.get("rows", [])
    assert len(doc.rows) == len(rows), where
    for row, exp in zip(doc.rows, rows, strict=True):
        txn = row.txn
        assert txn is not None, where
        assert row.row_index == exp["row_index"], where
        if "txn_date" in exp:
            assert txn.txn_date.isoformat() == exp["txn_date"], where
        if "direction" in exp:
            assert txn.direction.value == exp["direction"], where
        if "amount_paise" in exp:
            assert txn.amount_paise == exp["amount_paise"], where
        if "ref_id" in exp:
            assert txn.ref_id == exp["ref_id"], where
        if "ref_quality" in exp:
            assert txn.ref_quality.value == exp["ref_quality"], where
        if "channel" in exp:
            assert txn.channel.value == exp["channel"], where

    expected_checks = sorted(
        (c["row"], c["rule_id"], c["code"], c["severity"])
        for c in expected.get("checks", [])
    )
    assert _check_triples(doc) == expected_checks, where


def test_regenerated_layout_expected_matches_committed(tmp_path):
    summaries = write_layout_variants(str(tmp_path))
    for name in LAYOUT_VARIANTS:
        committed = json.loads((FIXTURES / name / "expected.json").read_text())
        assert summaries[name] == committed, name
