"""Phase 3a API tests: reconciliation, decisions, categories, isolation, cleanup."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from tools.synth.generator import generate_scenario

from app.models.entities import (
    Evidence,
    FeeFinding,
    GroupMember,
    MatchGroup,
    ReconciliationRun,
    Transaction,
    UserCategoryRule,
)
from tests.conftest import start_private_session, upload_file


@pytest.fixture(scope="module")
def synth_root(tmp_path_factory) -> Path:
    root = tmp_path_factory.mktemp("phase3a_api")
    for sid in ("happy_exact_ref", "batch_settlement", "fee_sms_gst"):
        generate_scenario(sid, 42, str(root))
    return root


def _upload_pair(client, headers, root: Path, sid: str):
    folder = root / sid
    bank_response = upload_file(
        client, headers, folder / "bank.xls", kind="bank_statement", filename="bank.xls"
    )
    assert bank_response.status_code == 201, bank_response.text
    upi_response = upload_file(
        client, headers, folder / "upi.json", kind="upi_report", filename="upi.json"
    )
    assert upi_response.status_code == 201, upi_response.text
    bank_id = bank_response.json()["document"]["id"]
    upi_id = upi_response.json()["document"]["id"]
    assert client.post(f"/api/documents/{bank_id}/confirm", headers=headers).status_code == 200
    assert client.post(f"/api/documents/{upi_id}/confirm", headers=headers).status_code == 200
    return bank_id, upi_id, bank_response.json(), upi_response.json()


def _create_run(client, headers, bank_id: str, upi_id: str) -> dict:
    response = client.post(
        "/api/reconciliations",
        json={"bank_document_id": bank_id, "upi_document_id": upi_id, "window_days": 2},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_run_requires_confirmed_documents_and_matching_kinds(client, synth_root):
    _, headers = start_private_session(client)
    folder = synth_root / "happy_exact_ref"
    bank = upload_file(client, headers, folder / "bank.xls", filename="bank.xls")
    upi = upload_file(client, headers, folder / "upi.json", kind="upi_report", filename="upi.json")
    bank_id = bank.json()["document"]["id"]
    upi_id = upi.json()["document"]["id"]

    unconfirmed = client.post(
        "/api/reconciliations",
        json={"bank_document_id": bank_id, "upi_document_id": upi_id},
        headers=headers,
    )
    assert unconfirmed.status_code == 422
    assert unconfirmed.json()["error"]["code"] == "document_not_confirmed"

    assert client.post(f"/api/documents/{bank_id}/confirm", headers=headers).status_code == 200
    assert client.post(f"/api/documents/{upi_id}/confirm", headers=headers).status_code == 200
    wrong_kind = client.post(
        "/api/reconciliations",
        json={"bank_document_id": upi_id, "upi_document_id": bank_id},
        headers=headers,
    )
    assert wrong_kind.status_code == 422
    assert wrong_kind.json()["error"]["code"] == "document_kind_mismatch"


def test_run_detail_groups_accept_and_reject_flow(client, synth_root):
    _, headers = start_private_session(client)
    bank_id, upi_id, _, _ = _upload_pair(client, headers, synth_root, "batch_settlement")
    run = _create_run(client, headers, bank_id, upi_id)
    assert run["stats"]["group_types"]["exact"] == 1
    assert run["stats"]["group_types"]["batch"] == 1
    assert run["stats"]["suggested_groups"] == 1
    assert run["group_count"] == 2
    assert run["fee_findings"] == []

    listed = client.get("/api/reconciliations").json()["runs"]
    assert any(item["id"] == run["id"] for item in listed)
    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    assert detail["stats"]["group_types"]["batch"] == 1

    groups = client.get(
        f"/api/reconciliations/{run['id']}/groups?type=batch"
    ).json()["groups"]
    assert len(groups) == 1
    batch = groups[0]
    assert batch["status"] == "suggested"
    assert batch["rule_id"] == "M3"
    assert len(batch["members"]) == 3
    assert len(batch["evidence"]) == 3
    assert batch["calc"]["upi_sum_paise"] == 100000

    accepted = client.post(
        f"/api/groups/{batch['id']}/decision",
        json={"decision": "accept"},
        headers=headers,
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    assert accepted.json()["decided_at"] is not None
    again = client.post(
        f"/api/groups/{batch['id']}/decision",
        json={"decision": "accept"},
        headers=headers,
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "invalid_group_state"

    run2 = _create_run(client, headers, bank_id, upi_id)
    batch2 = client.get(
        f"/api/reconciliations/{run2['id']}/groups?type=batch"
    ).json()["groups"][0]
    rejected = client.post(
        f"/api/groups/{batch2['id']}/decision",
        json={"decision": "reject"},
        headers=headers,
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    all_groups = client.get(f"/api/reconciliations/{run2['id']}/groups").json()["groups"]
    open_reasons = sorted(
        group["reason_code"] for group in all_groups if group["type"] == "open"
    )
    assert open_reasons == ["O05", "O09", "O09"]
    updated_run = client.get(f"/api/reconciliations/{run2['id']}").json()
    assert updated_run["stats"]["open_count"] == 3
    assert updated_run["stats"]["rejected_groups"] == 1
    assert updated_run["stats"]["suggested_groups"] == 0
    events = client.get("/api/audit").json()["events"]
    assert any(event["action"] == "group.accepted" for event in events)
    assert any(event["action"] == "group.rejected" for event in events)


def _canonical_groups(groups: list[dict]) -> list[tuple]:
    canonical = []
    for group in groups:
        canonical.append(
            (
                group["type"],
                group["rule_id"],
                group["status"],
                group["reason_code"],
                group["score"],
                group["explanation"],
                tuple(sorted(member["transaction_id"] for member in group["members"])),
                tuple(sorted(evidence["quote"] for evidence in group["evidence"])),
            )
        )
    return sorted(canonical, key=str)


def test_run_output_is_deterministic_across_repeated_runs(client, synth_root):
    _, headers = start_private_session(client)
    bank_id, upi_id, _, _ = _upload_pair(client, headers, synth_root, "batch_settlement")
    first = _create_run(client, headers, bank_id, upi_id)
    second = _create_run(client, headers, bank_id, upi_id)
    first_groups = client.get(f"/api/reconciliations/{first['id']}/groups").json()["groups"]
    second_groups = client.get(f"/api/reconciliations/{second['id']}/groups").json()["groups"]
    assert _canonical_groups(first_groups) == _canonical_groups(second_groups)
    assert first["stats"] == second["stats"]
    assert first["fee_findings"] == second["fee_findings"]


def test_fee_findings_and_categories_override_with_rule(client, synth_root):
    _, headers = start_private_session(client)
    bank_id, upi_id, bank_payload, upi_payload = _upload_pair(
        client, headers, synth_root, "fee_sms_gst"
    )
    run = _create_run(client, headers, bank_id, upi_id)
    assert len(run["fee_findings"]) == 1
    finding = run["fee_findings"][0]
    assert finding["rule_id"] == "F10"
    assert finding["fee_type"] == "sms_alert_charge"
    assert finding["detected_amount_paise"] == 5900
    assert finding["expected_gst_paise"] == 1062
    assert finding["status"] == "confirmed"
    assert finding["linked_transaction_id"] is not None

    categories = client.get("/api/categories").json()
    assert len(categories["categories"]) == 17
    assert categories["ruleset_version"] == "1.0"
    assert categories["user_rules"] == []

    bank_txn_id = bank_payload["rows"][1]["txn"]["id"]
    txn_list = client.get("/api/transactions").json()
    assert txn_list["count"] == len(txn_list["transactions"])
    assert any(item["id"] == bank_txn_id for item in txn_list["transactions"])

    patched = client.patch(
        f"/api/transactions/{bank_txn_id}/category",
        json={
            "category_id": "bank_fees",
            "save_rule": {"field": "narration", "pattern": "SMS ALERT"},
        },
        headers=headers,
    )
    assert patched.status_code == 200, patched.text
    body = patched.json()
    assert body["transaction"]["category_id"] == "bank_fees"
    assert body["transaction"]["category_source"] == "user"
    assert body["transaction"]["category_rule"].startswith("U-")
    assert body["saved_rule"]["pattern"] == "SMS ALERT"

    rules = client.get("/api/category-rules").json()["rules"]
    assert len(rules) == 1
    assert rules[0]["category_id"] == "bank_fees"

    created = client.post(
        "/api/category-rules",
        json={"field": "counterparty", "pattern": "SWIGGY", "category_id": "food_dining"},
        headers=headers,
    )
    assert created.status_code == 201
    rule_id = created.json()["id"]
    assert client.delete(f"/api/category-rules/{rule_id}", headers=headers).status_code == 204
    assert len(client.get("/api/category-rules").json()["rules"]) == 1

    bad = client.patch(
        f"/api/transactions/{bank_txn_id}/category",
        json={"category_id": "not_a_category"},
        headers=headers,
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "invalid_category"


def test_category_rule_updates_existing_payments_and_run_totals(client, synth_root):
    _, headers = start_private_session(client)
    bank_id, upi_id, bank_payload, upi_payload = _upload_pair(
        client, headers, synth_root, "happy_exact_ref"
    )
    bank_txn_id = bank_payload["rows"][0]["txn"]["id"]
    upi_txn_id = upi_payload["rows"][0]["txn"]["id"]
    run = _create_run(client, headers, bank_id, upi_id)
    assert run["stats"]["category_totals"]["food_dining"]["count"] == 2
    assert run["stats"]["category_totals"]["food_dining"]["debit_paise"] == 50000

    created = client.post(
        "/api/category-rules",
        json={
            "field": "counterparty",
            "pattern": "SWIGGY",
            "category_id": "shopping",
            "priority": 0,
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    rule_id = created.json()["id"]

    txns = {
        item["id"]: item
        for item in client.get("/api/transactions").json()["transactions"]
    }
    assert txns[bank_txn_id]["category_id"] == "shopping"
    assert txns[bank_txn_id]["category_source"] == "user"
    assert txns[bank_txn_id]["category_rule"] == f"U-{rule_id}"
    assert txns[upi_txn_id]["category_id"] == "shopping"
    assert txns[upi_txn_id]["category_rule"] == f"U-{rule_id}"

    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    totals = detail["stats"]["category_totals"]
    assert totals["shopping"]["count"] == 2
    assert totals["shopping"]["debit_paise"] == 50000
    assert "food_dining" not in totals

    manual = client.patch(
        f"/api/transactions/{upi_txn_id}/category",
        json={"category_id": "health"},
        headers=headers,
    )
    assert manual.status_code == 200, manual.text
    assert manual.json()["transaction"]["category_rule"] == "USER-OVERRIDE"
    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    totals = detail["stats"]["category_totals"]
    assert totals["shopping"]["debit_paise"] == 25000
    assert totals["health"]["debit_paise"] == 25000

    broad = client.post(
        "/api/category-rules",
        json={
            "field": "counterparty",
            "pattern": "SWIGGY",
            "category_id": "travel",
            "priority": -1,
        },
        headers=headers,
    )
    assert broad.status_code == 201, broad.text
    broad_id = broad.json()["id"]
    txns = {
        item["id"]: item
        for item in client.get("/api/transactions").json()["transactions"]
    }
    assert txns[bank_txn_id]["category_id"] == "travel"
    assert txns[bank_txn_id]["category_rule"] == f"U-{broad_id}"
    assert txns[upi_txn_id]["category_id"] == "health"
    assert txns[upi_txn_id]["category_rule"] == "USER-OVERRIDE"
    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    totals = detail["stats"]["category_totals"]
    assert totals["travel"]["debit_paise"] == 25000
    assert totals["health"]["debit_paise"] == 25000

    assert client.delete(f"/api/category-rules/{broad_id}", headers=headers).status_code == 204
    txns = {
        item["id"]: item
        for item in client.get("/api/transactions").json()["transactions"]
    }
    assert txns[bank_txn_id]["category_id"] == "shopping"
    assert txns[bank_txn_id]["category_rule"] == f"U-{rule_id}"
    assert txns[upi_txn_id]["category_id"] == "health"
    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    totals = detail["stats"]["category_totals"]
    assert totals["shopping"]["debit_paise"] == 25000
    assert totals["health"]["debit_paise"] == 25000

    assert client.delete(f"/api/category-rules/{rule_id}", headers=headers).status_code == 204
    txns = {
        item["id"]: item
        for item in client.get("/api/transactions").json()["transactions"]
    }
    assert txns[bank_txn_id]["category_id"] == "food_dining"
    assert txns[bank_txn_id]["category_source"] == "rule"
    assert txns[upi_txn_id]["category_id"] == "health"
    assert txns[upi_txn_id]["category_rule"] == "USER-OVERRIDE"
    detail = client.get(f"/api/reconciliations/{run['id']}").json()
    totals = detail["stats"]["category_totals"]
    assert totals["food_dining"]["count"] == 1
    assert totals["food_dining"]["debit_paise"] == 25000
    assert totals["health"]["debit_paise"] == 25000


def test_runs_and_categories_are_isolated_between_owners(app, synth_root):
    with TestClient(app, raise_server_exceptions=False) as client_a:
        _, headers_a = start_private_session(client_a)
        bank_id, upi_id, _, bank_payload = _upload_pair(
            client_a, headers_a, synth_root, "happy_exact_ref"
        )
        txn_id = bank_payload["rows"][0]["txn"]["id"]
        run = _create_run(client_a, headers_a, bank_id, upi_id)
        groups = client_a.get(
            f"/api/reconciliations/{run['id']}/groups"
        ).json()["groups"]
        group_id = groups[0]["id"]
        rule = client_a.post(
            "/api/category-rules",
            json={"field": "narration", "pattern": "SWIGGY", "category_id": "food_dining"},
            headers=headers_a,
        ).json()

        with TestClient(app, raise_server_exceptions=False) as client_b:
            _, headers_b = start_private_session(client_b)
            assert client_b.get("/api/reconciliations").json()["runs"] == []
            assert client_b.get(f"/api/reconciliations/{run['id']}").status_code == 404
            assert (
                client_b.get(f"/api/reconciliations/{run['id']}/groups").status_code == 404
            )
            assert (
                client_b.post(
                    f"/api/groups/{group_id}/decision",
                    json={"decision": "accept"},
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert (
                client_b.patch(
                    f"/api/transactions/{txn_id}/category",
                    json={"category_id": "other"},
                    headers=headers_b,
                ).status_code
                == 404
            )
            assert (
                client_b.delete(
                    f"/api/category-rules/{rule['id']}", headers=headers_b
                ).status_code
                == 404
            )
            assert client_b.get("/api/category-rules").json()["rules"] == []
            assert client_b.get("/api/categories").json()["user_rules"] == []
            assert client_b.get("/api/transactions").json() == {
                "count": 0,
                "transactions": [],
            }

        assert client_a.get(f"/api/reconciliations/{run['id']}").status_code == 200


def test_document_force_delete_and_delete_all_cascade_runs(client, db_sessionmaker, synth_root):
    _, headers = start_private_session(client)
    bank_id, upi_id, _, _ = _upload_pair(client, headers, synth_root, "fee_sms_gst")
    run = _create_run(client, headers, bank_id, upi_id)
    assert run["fee_findings"]

    summary = client.get("/api/privacy/summary").json()
    assert summary["counts"]["reconciliation_runs"] == 1
    assert summary["counts"]["fee_findings"] == 1

    blocked = client.delete(f"/api/documents/{bank_id}", headers=headers)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "document_in_use"
    forced = client.delete(f"/api/documents/{bank_id}?force=true", headers=headers)
    assert forced.status_code == 204
    with db_sessionmaker() as db:
        assert db.query(ReconciliationRun).count() == 0
        assert db.query(MatchGroup).count() == 0
        assert db.query(GroupMember).count() == 0
        assert db.query(Evidence).count() == 0
        assert db.query(FeeFinding).count() == 0
        assert db.query(Transaction).filter(Transaction.document_id == bank_id).count() == 0

    bank2, upi2, _, _ = _upload_pair(client, headers, synth_root, "fee_sms_gst")
    _create_run(client, headers, bank2, upi2)
    deleted = client.post("/api/privacy/delete-all", headers=headers).json()["deleted"]
    assert deleted["reconciliation_runs"] == 1
    assert deleted["fee_findings"] == 1
    with db_sessionmaker() as db:
        assert db.query(ReconciliationRun).count() == 0
        assert db.query(MatchGroup).count() == 0
        assert db.query(GroupMember).count() == 0
        assert db.query(Evidence).count() == 0
        assert db.query(FeeFinding).count() == 0
        assert db.query(UserCategoryRule).count() == 0
