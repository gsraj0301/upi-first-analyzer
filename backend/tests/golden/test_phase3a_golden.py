"""Phase 3a golden tests over all synthetic scenarios (answer-key alignment)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from tools.synth.generator import generate_all
from tools.synth.scenarios import SCENARIOS

from app.analysis.engine import reconcile
from app.analysis.models import AnalysisConfig, AnalysisTxn
from app.processing.pipeline import process_bank_document, process_upi_structured


@pytest.fixture(scope="module")
def generated(tmp_path_factory) -> Path:
    root = tmp_path_factory.mktemp("phase3a_synth")
    generate_all(str(root), 42)
    return root


def _to_analysis(txn, side: str, txn_id: str) -> AnalysisTxn:
    return AnalysisTxn(
        id=txn_id,
        side=side,
        txn_date=txn.txn_date,
        direction=txn.direction.value,
        amount_paise=txn.amount_paise,
        narration_raw=txn.narration_raw,
        channel=txn.channel.value,
        ref_id=txn.ref_id,
        ref_quality=txn.ref_quality.value,
        vpa=txn.vpa,
        counterparty=txn.counterparty,
        remarks=txn.remarks,
        linked_account_hint=txn.linked_account_hint,
        app_status=txn.app_status.value if txn.app_status else None,
        txn_type=txn.txn_type.value,
        is_fee=txn.is_fee,
        fee_type=txn.fee_type,
        fee_candidate_type=txn.fee_candidate_type,
        category_id=txn.category_id,
        category_source=txn.category_source,
        category_rule=txn.category_rule,
    )


def _scenario_inputs(root: Path, sid: str, answer: dict):
    folder = root / sid
    bank_doc = process_bank_document((folder / "bank.xls").read_bytes(), "bank.xls")
    upi_payload = json.loads((folder / "upi.json").read_text())
    upi_doc = process_upi_structured(upi_payload["rows"], upi_payload["meta"])
    skip_bank = {item["row"] for item in answer["skip_rows"] if item["side"] == "bank"}
    skip_upi = {item["row"] for item in answer["skip_rows"] if item["side"] == "upi"}
    bank = [
        _to_analysis(row.txn, "bank", f"bank:{row.row_index + 1}")
        for row in bank_doc.rows
        if row.txn is not None and row.row_index + 1 not in skip_bank
    ]
    upi = [
        _to_analysis(row.txn, "upi", f"upi:{row.row_index + 1}")
        for row in upi_doc.rows
        if row.txn is not None and row.row_index + 1 not in skip_upi
    ]
    return bank, upi


def _group_key(item: dict) -> tuple:
    if item["type"] == "open":
        return (
            "open",
            item["reason_code"],
            item["side"],
            item["row"],
        )
    return (
        item["type"],
        item["rule_id"],
        item["status"],
        tuple(item["bank_rows"]),
        tuple(sorted(item["upi_rows"])),
    )


def _expected_groups(answer: dict) -> list[dict]:
    groups = list(answer["groups"])
    if answer.get("expected_error") is None:
        has_base = any(
            group.get("bank_row") == 1 and group.get("upi_row") == 1 for group in groups
        )
        if not has_base:
            groups.insert(
                0,
                {
                    "type": "exact",
                    "rule_id": "M1",
                    "status": "auto",
                    "bank_row": 1,
                    "upi_row": 1,
                    "amount_paise": 25000,
                },
            )
    expected = []
    for group in groups:
        upi_rows = group.get("upi_rows")
        if upi_rows is None:
            upi_rows = [group["upi_row"]] if group.get("upi_row") is not None else []
        expected.append(
            {
                "type": group["type"],
                "rule_id": group["rule_id"],
                "status": group["status"],
                "bank_rows": [group["bank_row"]] if group.get("bank_row") is not None else [],
                "upi_rows": list(upi_rows),
            }
        )
    for item in answer["open_items"]:
        expected.append(
            {
                "type": "open",
                "reason_code": item["reason_code"],
                "side": item["side"],
                "row": item["row"],
            }
        )
    return expected


def _actual_groups(result) -> list[dict]:
    actual = []
    for group in result.groups:
        if group.type == "open":
            member = group.members[0]
            actual.append(
                {
                    "type": "open",
                    "reason_code": group.reason_code,
                    "side": member.side,
                    "row": int(member.transaction_id.split(":")[1]),
                }
            )
            continue
        actual.append(
            {
                "type": group.type,
                "rule_id": group.rule_id,
                "status": group.status,
                "bank_rows": sorted(
                    int(member.transaction_id.split(":")[1])
                    for member in group.members
                    if member.side == "bank"
                ),
                "upi_rows": sorted(
                    int(member.transaction_id.split(":")[1])
                    for member in group.members
                    if member.side == "upi"
                ),
            }
        )
    return actual


def _fee_key(fee: dict) -> tuple:
    return (
        fee["bank_row"],
        fee.get("gst_bank_row"),
        fee["rule_id"],
        fee["fee_type"],
        fee["fee_paise"],
        fee.get("gst_paise"),
        fee["status"],
    )


def _actual_fees(result, txns: list[AnalysisTxn]) -> list[dict]:
    by_id = {txn.id: txn for txn in txns}
    fees = []
    for finding in result.fee_findings:
        item = {
            "bank_row": int(finding.transaction_id.split(":")[1]),
            "rule_id": finding.rule_id,
            "fee_type": finding.fee_type,
            "fee_paise": finding.detected_amount_paise,
            "status": finding.status,
        }
        if finding.linked_transaction_id:
            item["gst_bank_row"] = int(finding.linked_transaction_id.split(":")[1])
            item["gst_paise"] = by_id[finding.linked_transaction_id].amount_paise
        fees.append(item)
    return fees


@pytest.mark.parametrize("sid", sorted(SCENARIOS))
def test_scenario_matches_answer_key(generated: Path, sid: str):
    answer = json.loads((generated / sid / "answer_key.json").read_text())
    if answer.get("expected_error") is not None:
        return
    bank, upi = _scenario_inputs(generated, sid, answer)
    result = reconcile(
        bank,
        upi,
        AnalysisConfig(ruleset_version="1.0"),
        bank_account_hint="bank:hdfc:7679",
    )

    actual_group_keys = sorted(_group_key(item) for item in _actual_groups(result))
    expected_group_keys = sorted(_group_key(item) for item in _expected_groups(answer))
    assert actual_group_keys == expected_group_keys, sid

    actual_fee_keys = sorted(_fee_key(item) for item in _actual_fees(result, bank + upi))
    expected_fee_keys = sorted(_fee_key(item) for item in answer["fees"])
    assert actual_fee_keys == expected_fee_keys, sid

    skip_keys = {
        f"{item['side']}:{item['row']}" for item in answer["skip_rows"]
    }
    expected_categories = {
        key: value for key, value in answer["categories"].items() if key not in skip_keys
    }
    actual_categories = {
        txn_id: assignment.category_id for txn_id, assignment in result.categories.items()
    }
    assert actual_categories == expected_categories, sid


def test_ambiguous_scenario_never_forces_a_match(generated: Path):
    answer = json.loads((generated / "ambiguous_same_amount" / "answer_key.json").read_text())
    bank, upi = _scenario_inputs(generated, "ambiguous_same_amount", answer)
    result = reconcile(bank, upi, AnalysisConfig(), bank_account_hint="bank:hdfc:7679")
    open_groups = [group for group in result.groups if group.type == "open"]
    assert len(open_groups) == 4
    assert [group.reason_code for group in open_groups] == ["O08"] * 4
    assert all(group.rule_id == "O08" for group in open_groups)
    assert all(len(group.members) == 1 for group in open_groups)
    assert all(group.evidence for group in open_groups)


def test_batch_settlement_is_suggested_and_exact(generated: Path):
    answer = json.loads((generated / "batch_settlement" / "answer_key.json").read_text())
    bank, upi = _scenario_inputs(generated, "batch_settlement", answer)
    result = reconcile(bank, upi, AnalysisConfig(), bank_account_hint="bank:hdfc:7679")
    batch = [group for group in result.groups if group.type == "batch"]
    assert len(batch) == 1
    assert batch[0].status == "suggested"
    assert sorted(m.role for m in batch[0].members) == ["member", "member", "primary"]


def test_repeated_reconciliation_output_is_identical(generated: Path):
    answer = json.loads((generated / "fee_adjusted_match" / "answer_key.json").read_text())
    bank, upi = _scenario_inputs(generated, "fee_adjusted_match", answer)
    config = AnalysisConfig(ruleset_version="1.0")
    first = reconcile(bank, upi, config, bank_account_hint="bank:hdfc:7679")
    second = reconcile(bank, upi, config, bank_account_hint="bank:hdfc:7679")
    assert first.groups == second.groups
    assert first.fee_findings == second.fee_findings
    assert first.categories == second.categories
    assert first.stats == second.stats
