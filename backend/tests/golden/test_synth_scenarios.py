"""Golden tests over all 21 synthetic scenarios generated at seed 42."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest
from tools.synth.generator import LAYOUT_VARIANTS, generate_all, generate_scenario
from tools.synth.pdf_writers import SYNTH_PDF_PASSWORD, write_pdf_fixtures
from tools.synth.scenarios import SCENARIOS

from app.analysis.money import gst_18
from app.processing.errors import FileProcessingError
from app.processing.extractors import read_workbook
from app.processing.mapping.hdfc import map_hdfc_workbook
from app.processing.pipeline import (
    process_bank_document,
    process_upi_pdf,
    process_upi_structured,
)
from app.schemas.common import AppStatus, Channel, RefQuality, RowStatus, TxnType

BANK_FORMATS = ("xls", "xlsx", "csv")
RULE_IDS = {f"N{i:02d}" for i in range(1, 12)} | {f"V{i:02d}" for i in range(1, 10)}


@pytest.fixture(scope="module")
def generated(tmp_path_factory) -> Path:
    root = tmp_path_factory.mktemp("synth_all")
    generate_all(str(root), 42)
    return root


def _answer(root: Path, sid: str) -> dict:
    return json.loads((root / sid / "answer_key.json").read_text())


def _upi_json(root: Path, sid: str) -> dict:
    return json.loads((root / sid / "upi.json").read_text())


def _upi_csv_rows(root: Path, sid: str) -> list[dict[str, str]]:
    with (root / sid / "upi.csv").open(newline="") as fh:
        return list(csv.DictReader(fh))


def _bank_doc(root: Path, sid: str, fmt: str = "xls"):
    path = root / sid / f"bank.{fmt}"
    return process_bank_document(path.read_bytes(), path.name)


def _upi_doc(root: Path, sid: str):
    data = _upi_json(root, sid)
    return process_upi_structured(data["rows"], data["meta"])


def _checks_1based(doc) -> list[tuple[int, str, str, str]]:
    return sorted(
        (r.row_index + 1, c.rule_id, c.code, c.severity.value)
        for r in doc.rows
        for c in r.checks
    )


def test_all_scenario_files_and_manifest(generated):
    manifest = json.loads((generated / "_manifest.json").read_text())
    assert manifest["scenarios"] == sorted(SCENARIOS)
    assert manifest["layouts"] == sorted(LAYOUT_VARIANTS)
    assert len(SCENARIOS) == 21

    for sid in SCENARIOS:
        folder = generated / sid
        for fmt in BANK_FORMATS:
            assert (folder / f"bank.{fmt}").is_file()
        assert (folder / "upi.json").is_file()
        assert (folder / "upi.csv").is_file()
        assert (folder / "bank.pdf").is_file()
        assert (folder / "upi.pdf").is_file()
        assert (folder / "answer_key.json").is_file()
    for name in LAYOUT_VARIANTS:
        assert (generated / "_layouts" / name / "expected.json").is_file()



def _pdf_signature(doc):
    return [
        (row.row_index, row.txn, row.checks)
        for row in doc.rows
    ]


def test_pdf_parity_all_scenarios(generated):
    for sid in SCENARIOS:
        folder = generated / sid
        bank_pdf = process_bank_document((folder / "bank.pdf").read_bytes(), "bank.pdf")
        bank_xls = _bank_doc(generated, sid)
        assert bank_pdf.meta.parser_id == "hdfc_pdf"
        assert bank_pdf.meta.parser_version == "1.0"
        assert bank_pdf.meta.source_format == "pdf"
        assert bank_pdf.meta.statement == bank_xls.meta.statement, sid
        assert _pdf_signature(bank_pdf) == _pdf_signature(bank_xls), sid

        if sid == "password_pdf":
            with pytest.raises(FileProcessingError) as exc:
                process_upi_pdf((folder / "upi.pdf").read_bytes())
            assert exc.value.code == "pdf_password_required"
            with pytest.raises(FileProcessingError) as exc:
                process_upi_pdf((folder / "upi.pdf").read_bytes(), password="wrong-pass")
            assert exc.value.code == "pdf_password_invalid"
            with pytest.raises(FileProcessingError) as exc:
                process_upi_pdf(
                    (folder / "upi.pdf").read_bytes(), password=SYNTH_PDF_PASSWORD
                )
            assert exc.value.code == "no_transactions_found"
            continue

        upi_pdf = process_upi_pdf((folder / "upi.pdf").read_bytes())
        upi_struct = _upi_doc(generated, sid)
        assert upi_pdf.meta.parser_id == "gpay_pdf"
        assert upi_pdf.meta.parser_version == "1.0"
        assert upi_pdf.meta.source_format == "pdf"
        assert upi_pdf.meta.statement == upi_struct.meta.statement, sid
        assert _pdf_signature(upi_pdf) == _pdf_signature(upi_struct), sid


def test_pdf_generation_is_deterministic_all_scenarios(tmp_path):
    first = tmp_path / "one"
    second = tmp_path / "two"
    write_pdf_fixtures(str(first))
    write_pdf_fixtures(str(second))
    for sid in SCENARIOS:
        for name in ("bank.pdf", "upi.pdf"):
            assert (first / sid / name).read_bytes() == (second / sid / name).read_bytes(), (
                sid,
                name,
            )


def test_pdf_multipage_and_wrapped_fixtures(generated):
    from pypdf import PdfReader

    multi_bank = PdfReader(generated / "mixed_channels_bank" / "bank.pdf")
    assert len(multi_bank.pages) >= 2
    multi_upi = PdfReader(generated / "refund_pair" / "upi.pdf")
    assert len(multi_upi.pages) >= 2

    wrapped_bank = process_bank_document(
        (generated / "wrapped_pdf_narration" / "bank.pdf").read_bytes(), "bank.pdf"
    )
    assert wrapped_bank.rows[1].txn.narration_raw == (
        "UPI-APOLLO PHARMACY-apollo@okaxis-HDFC-412345678915-MEDICAL"
    )
    wrapped_upi = process_upi_pdf(
        (generated / "wrapped_pdf_narration" / "upi.pdf").read_bytes()
    )
    assert wrapped_upi.rows[1].txn.remarks == "Paid for MEDICAL\nwith UPI Circle"


def test_committed_pdf_fixtures_parse_like_generated(generated):
    committed = Path(__file__).resolve().parents[1] / "fixtures" / "pdf"
    for sid in SCENARIOS:
        for name in ("bank.pdf", "upi.pdf"):
            committed_path = committed / sid / name
            assert committed_path.is_file(), (sid, name)
        bank_committed = process_bank_document(
            (committed / sid / "bank.pdf").read_bytes(), "bank.pdf"
        )
        bank_generated = process_bank_document(
            (generated / sid / "bank.pdf").read_bytes(), "bank.pdf"
        )
        assert _pdf_signature(bank_committed) == _pdf_signature(bank_generated), sid
        if sid == "password_pdf":
            with pytest.raises(FileProcessingError) as committed_exc:
                process_upi_pdf((committed / sid / "upi.pdf").read_bytes())
            with pytest.raises(FileProcessingError) as generated_exc:
                process_upi_pdf((generated / sid / "upi.pdf").read_bytes())
            assert committed_exc.value.code == generated_exc.value.code
            continue
        upi_committed = process_upi_pdf(
            (committed / sid / "upi.pdf").read_bytes()
        )
        upi_generated = process_upi_pdf(
            (generated / sid / "upi.pdf").read_bytes()
        )
        assert _pdf_signature(upi_committed) == _pdf_signature(upi_generated), sid

def test_bank_format_parity_all_scenarios(generated):
    for sid in SCENARIOS:
        tables = {}
        for fmt in BANK_FORMATS:
            path = generated / sid / f"bank.{fmt}"
            table = map_hdfc_workbook(read_workbook(path.read_bytes(), path.name))
            tables[fmt] = table
        base = tables["xls"]
        for fmt in ("xlsx", "csv"):
            other = tables[fmt]
            assert other.metadata == base.metadata, (sid, fmt)
            assert [r.cells for r in other.rows] == [r.cells for r in base.rows], (sid, fmt)
        docs = {fmt: _bank_doc(generated, sid, fmt) for fmt in BANK_FORMATS}
        for fmt in ("xlsx", "csv"):
            assert docs[fmt].meta.statement == docs["xls"].meta.statement, (sid, fmt)
            assert docs[fmt].rows == docs["xls"].rows, (sid, fmt)


def test_upi_json_csv_parity(generated):
    for sid in SCENARIOS:
        if sid == "password_pdf":
            continue
        json_doc = _upi_doc(generated, sid)
        csv_doc = process_upi_structured(
            _upi_csv_rows(generated, sid), _upi_json(generated, sid)["meta"]
        )
        assert csv_doc.meta == json_doc.meta, sid
        assert csv_doc.rows == json_doc.rows, sid


def test_answer_key_contract(generated):
    for sid in SCENARIOS:
        answer = _answer(generated, sid)
        assert answer["scenario"] == sid
        assert answer["seed"] == 42
        assert answer["ruleset_version"] == "1.0"
        assert answer["bank"]["parser_id"] == "hdfc_excel"
        assert answer["bank"]["parser_version"] == "1.0"
        assert answer["upi"]["parser_id"] == "gpay_structured"
        assert answer["upi"]["parser_version"] == "1.0"

        b_count = answer["bank"]["row_count"]
        u_count = answer["upi"]["row_count"]
        doc_b = _bank_doc(generated, sid)
        assert len(doc_b.rows) == b_count
        if sid != "password_pdf":
            doc_u = _upi_doc(generated, sid)
            assert len(doc_u.rows) == u_count
        else:
            assert u_count == 0

        for side, count in (("bank", b_count), ("upi", u_count)):
            for check in answer[side]["checks"]:
                assert 1 <= check["row"] <= count
                assert check["rule_id"] in RULE_IDS
                assert check["severity"] in {"warn", "error"}

        for key in answer["categories"]:
            side, ref = key.split(":")
            limit = b_count if side == "bank" else u_count
            assert 1 <= int(ref) <= limit
        for skip in answer["skip_rows"]:
            limit = b_count if skip["side"] == "bank" else u_count
            assert 1 <= skip["row"] <= limit
        for group in answer["groups"]:
            if group.get("bank_row") is not None:
                assert 1 <= group["bank_row"] <= b_count
            if u_count and group.get("upi_row") is not None:
                assert 1 <= group["upi_row"] <= u_count
        for fee in answer["fees"]:
            assert 1 <= fee["bank_row"] <= b_count
            if "gst_bank_row" in fee:
                assert 1 <= fee["gst_bank_row"] <= b_count
            if "gst_paise" in fee:
                assert fee["gst_paise"] == gst_18(fee["fee_paise"])
                assert fee["fee_paise"] * 18 // 100 in {
                    fee["gst_paise"],
                    fee["gst_paise"] - 1,
                }


def test_pipeline_row_checks_match_answer_keys(generated):
    for sid in SCENARIOS:
        answer = _answer(generated, sid)
        bank_doc = _bank_doc(generated, sid)
        upi_doc = _upi_doc(generated, sid) if sid != "password_pdf" else None

        expected_bank = sorted(
            (c["row"], c["rule_id"], c["code"], c["severity"]) for c in answer["bank"]["checks"]
        )
        assert _checks_1based(bank_doc) == expected_bank, sid
        expected_upi = sorted(
            (c["row"], c["rule_id"], c["code"], c["severity"]) for c in answer["upi"]["checks"]
        )
        assert (_checks_1based(upi_doc) if upi_doc else []) == expected_upi, sid


def test_scenario_specific_checks(generated):
    amb_b = _bank_doc(generated, "ambiguous_same_amount")
    assert [(r.row_index + 1, c.rule_id) for r in amb_b.rows for c in r.checks] == [
        (2, "N06"),
        (3, "N06"),
    ]
    amb_u = _upi_doc(generated, "ambiguous_same_amount")
    assert [(r.row_index + 1, c.rule_id) for r in amb_u.rows for c in r.checks] == [
        (2, "N06"),
        (3, "N06"),
    ]
    assert _answer(generated, "ambiguous_same_amount")["open_items"] == [
        {"side": "bank", "row": 2, "reason_code": "O08"},
        {"side": "bank", "row": 3, "reason_code": "O08"},
        {"side": "upi", "row": 2, "reason_code": "O08"},
        {"side": "upi", "row": 3, "reason_code": "O08"},
    ]

    dup = _bank_doc(generated, "duplicate_bank_row")
    assert [(r.row_index + 1, c.rule_id, c.code) for r in dup.rows for c in r.checks] == [
        (3, "V03", "duplicate_row")
    ]
    assert dup.rows[2].status == RowStatus.flagged
    assert dup.rows[1].txn.ref_id == dup.rows[2].txn.ref_id == "412345678913"
    assert _answer(generated, "duplicate_bank_row")["skip_rows"] == [
        {"side": "bank", "row": 3}
    ]

    broken = _bank_doc(generated, "broken_balance_row")
    assert [(r.row_index + 1, c.rule_id, c.code) for r in broken.rows for c in r.checks] == [
        (2, "V04", "balance_mismatch")
    ]
    assert broken.rows[1].status == RowStatus.flagged
    assert broken.rows[1].txn.balance_after_paise == 124973000


def test_fee_scenarios_gst_and_candidates(generated):
    assert gst_18(5900) == 1062
    assert gst_18(3333) == 600
    assert gst_18(12505) == 2251
    assert gst_18(5000) == 900

    sms = _bank_doc(generated, "fee_sms_gst")
    assert sms.rows[1].txn.fee_candidate_type == "sms_alert_charge"
    assert sms.rows[1].txn.amount_paise == 5900
    assert sms.rows[2].txn.amount_paise == 1062
    assert sms.rows[2].txn.fee_candidate_type is None
    assert sms.rows[1].txn.is_fee is False
    sms_fee = _answer(generated, "fee_sms_gst")["fees"][0]
    assert sms_fee == {
        "bank_row": 2,
        "gst_bank_row": 3,
        "rule_id": "F10",
        "fee_type": "sms_alert_charge",
        "fee_paise": 5900,
        "gst_paise": 1062,
        "status": "confirmed",
    }

    min_bal = _bank_doc(generated, "fee_min_balance")
    assert min_bal.rows[1].txn.fee_candidate_type == "min_balance_penalty"
    card = _bank_doc(generated, "fee_debit_card_annual")
    assert card.rows[1].txn.fee_candidate_type == "debit_card_fee"
    assert card.rows[2].txn.fee_candidate_type is None

    adjusted = _bank_doc(generated, "fee_adjusted_match")
    assert adjusted.rows[2].txn.fee_candidate_type == "pg_settlement_fee"
    assert adjusted.rows[2].txn.amount_paise == 5000
    assert adjusted.rows[3].txn.amount_paise == 900

    suspected = _bank_doc(generated, "fee_suspected_unknown")
    assert suspected.rows[1].txn.fee_candidate_type is None
    assert suspected.rows[1].txn.amount_paise == 1500
    assert _answer(generated, "fee_suspected_unknown")["fees"][0]["status"] == "suspected"

    rounding = _bank_doc(generated, "gst_rounding")
    assert rounding.rows[1].txn.fee_candidate_type == "sms_alert_charge"
    assert rounding.rows[2].txn.fee_candidate_type is None
    assert rounding.rows[3].txn.fee_candidate_type == "debit_card_fee"
    assert rounding.rows[4].txn.fee_candidate_type is None
    fees = _answer(generated, "gst_rounding")["fees"]
    assert [(f["fee_paise"], f["gst_paise"]) for f in fees] == [(3333, 600), (12505, 2251)]


def test_mixed_channels_bank(generated):
    doc = _bank_doc(generated, "mixed_channels_bank")
    assert [r.txn.channel for r in doc.rows] == [
        Channel.UPI,
        Channel.NEFT,
        Channel.IMPS,
        Channel.POS,
        Channel.ACH,
        Channel.BILLPAY,
    ]
    assert [r.txn.ref_quality for r in doc.rows] == [
        RefQuality.full,
        RefQuality.full,
        RefQuality.full,
        RefQuality.partial,
        RefQuality.partial,
        RefQuality.none,
    ]
    assert [r.txn.ref_id for r in doc.rows] == [
        "412345678901",
        "UTR2611051234567890123",
        "UTR2611059876543210987",
        "123456",
        "UTIB0000123",
        None,
    ]
    assert [r.txn.direction.value for r in doc.rows] == [
        "debit", "debit", "credit", "debit", "debit", "debit"
    ]
    assert _answer(generated, "mixed_channels_bank")["open_items"] == [
        {"side": "bank", "row": i, "reason_code": "O05"} for i in range(2, 7)
    ]


def test_wrapped_pdf_narration_preserves_newline(generated):
    raw = _upi_json(generated, "wrapped_pdf_narration")
    assert "\n" in raw["rows"][1]["remark"]
    json_doc = process_upi_structured(raw["rows"], raw["meta"])
    assert json_doc.rows[1].txn.remarks == "Paid for MEDICAL\nwith UPI Circle"
    csv_doc = process_upi_structured(_upi_csv_rows(generated, "wrapped_pdf_narration"), raw["meta"])
    assert csv_doc.rows[1].txn.remarks == "Paid for MEDICAL\nwith UPI Circle"


def test_password_pdf_scenario(generated):
    folder = generated / "password_pdf"
    data = json.loads((folder / "upi.json").read_text())
    assert data == {"meta": {"encrypted": True, "requires_password": True}, "rows": []}
    with (folder / "upi.csv").open(newline="") as fh:
        rows = list(csv.reader(fh))
    assert rows == [["date", "time", "detail", "upi_ref", "bank_hint", "remark", "status"]]
    answer = _answer(generated, "password_pdf")
    assert answer["expected_error"] == {
        "stage": "upi_extract",
        "code": "pdf_password_required",
    }
    assert answer["upi"]["row_count"] == 0
    assert process_upi_structured(data["rows"], data["meta"]).rows == ()
    assert _bank_doc(generated, "password_pdf").rows[0].txn.channel == Channel.UPI


def test_upi_status_and_type_scenarios(generated):
    failed = _upi_doc(generated, "failed_in_app")
    assert failed.rows[1].txn.app_status == AppStatus.failed
    pending = _upi_doc(generated, "pending_in_app")
    assert pending.rows[1].txn.app_status == AppStatus.pending
    refund = _upi_doc(generated, "refund_pair")
    assert [r.txn.txn_type for r in refund.rows] == [
        TxnType.payment,
        TxnType.payment,
        TxnType.refund,
    ]
    assert refund.rows[2].txn.amount_paise == 30000

    other = _upi_doc(generated, "other_linked_account")
    assert [r.txn.linked_account_hint for r in other.rows] == [
        "bank:hdfc:7679",
        "bank:bank_of_india:0785",
        "card:sbi",
    ]


def test_non_password_scenarios_have_no_expected_error(generated):
    for sid in SCENARIOS:
        if sid == "password_pdf":
            continue
        assert _answer(generated, sid)["expected_error"] is None


def test_generation_is_deterministic(generated, tmp_path_factory):
    other = tmp_path_factory.mktemp("synth_repeat")
    generate_all(str(other), 42)

    def _files(root: Path) -> dict[str, bytes]:
        return {
            str(p.relative_to(root)): p.read_bytes()
            for p in sorted(root.rglob("*"))
            if p.is_file()
        }

    first = _files(generated)
    second = _files(other)
    assert first.keys() == second.keys()
    differing = [name for name in first if first[name] != second[name]]
    assert not differing


def test_single_scenario_generation(tmp_path_factory):
    out = tmp_path_factory.mktemp("single")
    answer = generate_scenario("happy_exact_ref", 42, str(out))
    assert answer["scenario"] == "happy_exact_ref"
    assert answer["seed"] == 42
    assert (out / "happy_exact_ref" / "bank.xls").is_file()
    assert (out / "happy_exact_ref" / "upi.json").is_file()
    assert not (out / "_layouts").exists()
