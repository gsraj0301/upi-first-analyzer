"""Phase 2 API flow tests: private session, upload, row fix/confirm, privacy."""

from __future__ import annotations

import csv
import io
import logging
import re
import tempfile
from datetime import UTC, datetime, timedelta  # noqa: UP017
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import LargeBinary, text

from app.core.logging import PIIRedactionFilter
from app.models.entities import Consent, Document, ImportRow, Owner, Transaction
from app.services.purge import purge_expired
from tests.conftest import start_private_session, upload_file

STANDARD = Path(__file__).resolve().parents[1] / "fixtures" / "layouts" / "standard"


class TestSession:
    def test_private_session_cookie_and_me(self, client):
        body, headers = start_private_session(client)
        assert body["mode"] == "private"
        assert body["csrf_token"]
        assert client.cookies.get("upi_session")
        assert body["expires_at"]
        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["mode"] == "private"
        assert me.json()["csrf_token"] == body["csrf_token"]

    def test_private_session_rotates_token(self, client):
        body1, headers1 = start_private_session(client)
        body2, headers2 = start_private_session(client)
        assert body2["csrf_token"] != body1["csrf_token"]
        assert client.cookies.get("upi_session")
        me = client.get("/api/auth/me", headers=headers2)
        assert me.status_code == 200
        assert me.json()["csrf_token"] == body2["csrf_token"]

    def test_csrf_required_for_mutations(self, client):
        start_private_session(client)
        assert client.post("/api/auth/logout").status_code == 403
        _, headers = start_private_session(client)
        assert client.post(
            "/api/auth/logout", headers={"X-CSRF-Token": "wrong"}
        ).status_code == 403
        assert client.post("/api/auth/logout", headers=headers).status_code == 204

    def test_logout_private_purges_data(self, client, db_sessionmaker):
        body, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        assert client.post("/api/auth/logout", headers=headers).status_code == 204
        assert client.get("/api/auth/me").status_code == 401
        with db_sessionmaker() as db:
            assert db.query(Owner).count() == 0


class TestAuth:
    def test_register_upgrade_keeps_document(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        response = client.post(
            "/api/auth/register",
            json={"email": "user@example.com", "password": "0123456789ab"},
            headers=headers,
        )
        assert response.status_code == 201, response.text
        assert response.json()["mode"] == "account"
        assert response.json()["user"]["email"] == "user@example.com"
        assert client.get("/api/auth/me").json()["mode"] == "account"
        with db_sessionmaker() as db:
            assert db.query(Document).count() == 1

    def test_register_duplicate_and_short_password(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "dup@example.com", "password": "0123456789ab"},
        )
        response = client.post(
            "/api/auth/register",
            json={"email": "DUP@example.com", "password": "0123456789ab"},
        )
        assert response.status_code == 409, response.text
        assert response.json()["error"]["code"] == "email_taken"
        response = client.post(
            "/api/auth/register", json={"email": "short@example.com", "password": "short"}
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "password_too_short"

    def test_login_wrong_password_is_generic(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "login@example.com", "password": "0123456789ab"},
        )
        response = client.post(
            "/api/auth/login",
            json={"email": "login@example.com", "password": "wrongwrong1"},
        )
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "invalid_credentials"
        response = client.post(
            "/api/auth/login",
            json={"email": "missing@example.com", "password": "0123456789ab"},
        )
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "invalid_credentials"

    def test_login_issues_new_session(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "new@example.com", "password": "0123456789ab"},
        )
        r1 = client.post(
            "/api/auth/login",
            json={"email": "new@example.com", "password": "0123456789ab"},
        )
        token1 = r1.cookies.get("upi_session")
        r2 = client.post(
            "/api/auth/login",
            json={"email": "new@example.com", "password": "0123456789ab"},
        )
        assert r2.status_code == 200
        assert r2.cookies.get("upi_session") != token1

    def test_rate_limit_login(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "limit@example.com", "password": "0123456789ab"},
        )
        for _ in range(10):
            client.post(
                "/api/auth/login",
                json={"email": "limit@example.com", "password": "badbadbad1"},
            )
        response = client.post(
            "/api/auth/login",
            json={"email": "limit@example.com", "password": "badbadbad1"},
        )
        assert response.status_code == 429
        assert response.json()["error"]["code"] == "rate_limited"


class TestUpload:
    def test_standard_upload_confirms_and_receipt_matches_db(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        assert response.status_code == 201, response.text
        body = response.json()
        document = body["document"]
        assert document["kind"] == "bank_statement"
        assert document["provider"] == "hdfc"
        assert document["account_masked"] == "7679"
        assert document["status"] == "parsed"
        assert body["issues_summary"]["errors"] == 0
        assert body["issues_summary"]["balance_chain"] == "ok"
        receipt = body["privacy_receipt"]
        assert receipt["stored"]["documents"] == 1
        assert receipt["stored"]["import_rows"] == 1
        assert receipt["stored"]["transactions"] == 1
        assert receipt["not_stored"] == [
            "uploaded_file",
            "pdf_password",
            "full_account_number",
        ]
        assert receipt["account_masked"] == "7679"
        with db_sessionmaker() as db:
            assert db.query(Document).count() == receipt["stored"]["documents"]
            assert db.query(ImportRow).count() == receipt["stored"]["import_rows"]
            assert db.query(Transaction).count() == receipt["stored"]["transactions"]
        confirm = client.post(
            f"/api/documents/{document['id']}/confirm", headers=headers
        )
        assert confirm.status_code == 200
        assert confirm.json()["document"]["status"] == "confirmed"

    def test_upload_requires_consent(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(
            client, headers, STANDARD / "bank.xlsx", consent_version=""
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "consent_required"
        response = upload_file(
            client, headers, STANDARD / "bank.xlsx", consent_version="old-version"
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "consent_version_mismatch"
        upload_file(client, headers, STANDARD / "bank.xlsx")
        with db_sessionmaker() as db:
            assert db.query(Consent).count() == 1

    def test_upload_unsupported_and_missing_header(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = client.post(
            "/api/documents",
            files={"file": ("notes.txt", b"hello statement", "text/plain")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "unsupported_file_type"
        response = client.post(
            "/api/documents",
            files={"file": ("locked.pdf", b"%PDF-1.4 fake", "application/pdf")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
                "pdf_password": "x",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "parse_failed"
        response = client.post(
            "/api/documents",
            files={"file": ("empty.xlsx", b"", "application/octet-stream")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "parse_failed"
        csv_text = "Name,Value\nAlice,1\n"
        response = client.post(
            "/api/documents",
            files={"file": ("noheader.csv", csv_text.encode(), "text/csv")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "header_not_found"
        with db_sessionmaker() as db:
            assert db.query(Document).count() == 0

    def test_upload_row_cap(self, client):
        _, headers = start_private_session(client)
        rows = [["date", "narration", "withdrawal", "deposit", "balance"]]
        for i in range(5001):
            rows.append(
                [f"0{i % 30 + 1}/11/2026", f"narration {i}", "", "10.00", "100.00"]
            )
        buffer = io.StringIO()
        csv.writer(buffer).writerows(rows)
        response = client.post(
            "/api/documents",
            files={"file": ("many.csv", buffer.getvalue().encode(), "text/csv")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "too_many_rows"

    def test_upload_file_size_cap(self, client):
        _, headers = start_private_session(client)
        response = client.post(
            "/api/documents",
            files={
                "file": (
                    "big.xlsx",
                    b"0" * (10 * 1024 * 1024 + 1),
                    "application/octet-stream",
                )
            },
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "file_too_large"

    def test_upload_document_no_cap(self, client):
        _, headers = start_private_session(client)
        for i in range(5):
            response = upload_file(client, headers, STANDARD / "bank.xlsx")
            assert response.status_code == 201, f"upload {i+1} failed: {response.text}"

    def test_upload_upi_structured(self, client, tmp_path):
        from tools.synth.generator import generate_scenario

        generate_scenario("happy_exact_ref", 42, str(tmp_path))
        _, headers = start_private_session(client)
        upi_path = tmp_path / "happy_exact_ref" / "upi.json"
        assert upi_path.exists()
        response = upload_file(
            client, headers, upi_path, kind="upi_report", provider="auto"
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["document"]["provider"] == "gpay"
        assert body["document"]["kind"] == "upi_report"
        assert body["issues_summary"]["balance_chain"] == "not_applicable"

    def test_raw_file_not_persisted(
        self, client, db_sessionmaker, tmp_path, monkeypatch
    ):
        spool_dir = tmp_path / "spool"
        spool_dir.mkdir()
        monkeypatch.setattr(tempfile, "tempdir", str(spool_dir))
        _, headers = start_private_session(client)
        header = (
            "Date,Narration,Chq./Ref.No.,Value Dt,"
            "Withdrawal Amt.,Deposit Amt.,Closing Balance"
        )
        filler = "UPI-SYNTHETIC-COUNTERPARTY-" + ("X" * 900)
        lines = [
            "Statement From 01/11/2026 To 30/11/2026",
            "Account No: XXXXXX7679",
            "Opening Balance: 1000.00",
            "",
            header,
        ]
        balance = 100000
        for index in range(1200):
            balance += 100
            lines.append(
                f"05/11/2026,{filler}-{index},,05/11/2026,,1.00,"
                f"{balance / 100:.2f}"
            )
        payload = "\n".join(lines).encode()
        assert len(payload) > 1024 * 1024
        response = client.post(
            "/api/documents",
            files={"file": ("large.csv", payload, "text/csv")},
            data={
                "kind": "bank_statement",
                "provider": "auto",
                "consent_version": "2026-12-27",
            },
            headers=headers,
        )
        assert response.status_code == 201, response.text
        assert list(spool_dir.iterdir()) == []
        with db_sessionmaker() as db:
            docs = db.query(Document).all()
            assert len(docs) == 1
            assert docs[0].file_hmac is not None
            assert docs[0].account_hmac is not None
            assert docs[0].row_count == 1200
            for table in Document.metadata.tables.values():
                assert not any(
                    isinstance(column.type, LargeBinary) for column in table.columns
                )


class TestDocumentStats:
    def test_document_stats_returns_totals_and_categories(self, client):
        _, headers = start_private_session(client)
        upload = upload_file(client, headers, STANDARD / "bank.xlsx")
        assert upload.status_code == 201, upload.text
        doc_id = upload.json()["document"]["id"]

        response = client.get(f"/api/documents/{doc_id}/stats", headers=headers)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["document"]["id"] == doc_id
        stats = body["stats"]
        assert stats["transaction_count"] > 0
        assert stats["net_paise"] == stats["credit_total_paise"] - stats["debit_total_paise"]
        assert isinstance(stats["category_totals"], dict)
        total_count = sum(v["count"] for v in stats["category_totals"].values())
        assert total_count == stats["transaction_count"]

    def test_document_stats_hides_other_owners_document(self, client, app):
        _, headers_a = start_private_session(client)
        upload = upload_file(client, headers_a, STANDARD / "bank.xlsx")
        doc_id = upload.json()["document"]["id"]

        with TestClient(app, raise_server_exceptions=False) as other:
            _, headers_b = start_private_session(other)
            response = other.get(f"/api/documents/{doc_id}/stats", headers=headers_b)
            assert response.status_code == 404


class TestRowEdit:
    def test_fix_broken_balance_row(self, client, tmp_path, db_sessionmaker):
        from tools.synth.generator import generate_scenario

        generate_scenario("broken_balance_row", 42, str(tmp_path))
        _, headers = start_private_session(client)
        response = upload_file(
            client, headers, tmp_path / "broken_balance_row" / "bank.xlsx"
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["issues_summary"]["errors"] == 1
        confirm = client.post(
            f"/api/documents/{body['document']['id']}/confirm", headers=headers
        )
        assert confirm.status_code == 409
        assert confirm.json()["error"]["code"] == "error_checks_remain"
        flagged = [row for row in body["rows"] if row["status"] == "flagged"][0]
        message = flagged["checks"][0]["message"]
        expected = (
            re.search(r"expected closing balance ₹([\d,]+\.\d{2})", message)
            .group(1)
            .replace(",", "")
        )
        patch = client.patch(
            f"/api/documents/{body['document']['id']}/rows/{flagged['id']}",
            json={"cells": {"balance": expected}},
            headers=headers,
        )
        assert patch.status_code == 200, patch.text
        assert patch.json()["row"]["status"] == "ok"
        assert patch.json()["row"]["checks"] == []
        assert patch.json()["document"]["status"] == "parsed"
        assert patch.json()["issues_summary"]["errors"] == 0
        confirm = client.post(
            f"/api/documents/{body['document']['id']}/confirm", headers=headers
        )
        assert confirm.status_code == 200
        with db_sessionmaker() as db:
            assert db.query(Transaction).count() == 2
        audit = client.get("/api/audit").json()["events"]
        actions = [event["action"] for event in audit]
        assert "document.row_fixed" in actions
        assert "document.confirmed" in actions

    def test_skip_row_removes_transaction(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        document_id = response.json()["document"]["id"]
        row = response.json()["rows"][0]
        patch = client.patch(
            f"/api/documents/{document_id}/rows/{row['id']}",
            json={"status": "skipped"},
            headers=headers,
        )
        assert patch.status_code == 200
        assert patch.json()["row"]["status"] == "skipped"
        confirm = client.post(
            f"/api/documents/{document_id}/confirm", headers=headers
        )
        assert confirm.status_code == 200
        with db_sessionmaker() as db:
            assert db.query(Transaction).count() == 0

    def test_patch_confirmed_document_rejected(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        document_id = response.json()["document"]["id"]
        client.post(f"/api/documents/{document_id}/confirm", headers=headers)
        response = client.patch(
            f"/api/documents/{document_id}/rows/{response.json()['rows'][0]['id']}",
            json={"cells": {"narration": "changed"}},
            headers=headers,
        )
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "document_confirmed"

    def test_patch_invalid_field_and_empty(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        document_id = response.json()["document"]["id"]
        row = response.json()["rows"][0]
        patch = client.patch(
            f"/api/documents/{document_id}/rows/{row['id']}",
            json={"cells": {"not_a_field": "x"}},
            headers=headers,
        )
        assert patch.status_code == 422
        assert patch.json()["error"]["code"] == "invalid_field"
        patch = client.patch(
            f"/api/documents/{document_id}/rows/{row['id']}", json={}, headers=headers
        )
        assert patch.status_code == 422
        assert patch.json()["error"]["code"] == "empty_update"

    def test_delete_document_cascades(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        document_id = response.json()["document"]["id"]
        delete = client.delete(f"/api/documents/{document_id}", headers=headers)
        assert delete.status_code == 204
        assert client.get(f"/api/documents/{document_id}").status_code == 404
        with db_sessionmaker() as db:
            assert db.query(Document).count() == 0
            assert db.query(ImportRow).count() == 0
            assert db.query(Transaction).count() == 0
        audit_events = client.get("/api/audit").json()["events"]
        assert any(event["action"] == "document.deleted" for event in audit_events)

    def test_delete_document_force_removes_referencing_runs(
        self, client, db_sessionmaker
    ):
        _, headers = start_private_session(client)
        response = upload_file(client, headers, STANDARD / "bank.xlsx")
        document_id = response.json()["document"]["id"]
        with db_sessionmaker() as db:
            doc = db.query(Document).filter(Document.id == document_id).one()
            db.execute(
                text(
                    "INSERT INTO reconciliation_runs "
                    "(id, owner_id, bank_document_id, upi_document_id, window_days, "
                    "refund_window_days, ruleset_version, stats_json, created_at) "
                    "VALUES ('run-1', :owner_id, :doc_id, :doc_id, 2, 14, '1.0', '{}', "
                    "CURRENT_TIMESTAMP)"
                ),
                {"owner_id": doc.owner_id, "doc_id": document_id},
            )
            db.commit()
        blocked = client.delete(f"/api/documents/{document_id}", headers=headers)
        assert blocked.status_code == 409
        assert blocked.json()["error"]["code"] == "document_in_use"
        forced = client.delete(
            f"/api/documents/{document_id}?force=true", headers=headers
        )
        assert forced.status_code == 204
        with db_sessionmaker() as db:
            remaining = db.execute(
                text("SELECT COUNT(*) FROM reconciliation_runs")
            ).scalar()
            assert remaining == 0
            assert db.query(Document).count() == 0


class TestPrivacy:
    def test_privacy_summary_counts(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        summary = client.get("/api/privacy/summary").json()
        assert summary["mode"] == "private"
        assert summary["counts"]["documents"] == 1
        assert summary["counts"]["import_rows"] == 1
        assert summary["counts"]["transactions"] == 1
        assert summary["retention"]["private_session_ttl_hours"] == 24
        assert summary["region"] == "Singapore"
        assert summary["subprocessors"]
        assert summary["consent"]["active"] is True
        assert summary["consent"]["policy_version"] == "2026-12-27"
        assert summary["documents"][0]["account_masked"] == "7679"
        with db_sessionmaker() as db:
            docs = db.query(Document).all()
            assert docs[0].account_hmac is not None
            assert len(docs[0].account_hmac) == 64

    def test_delete_all_removes_derived_data_keeps_session(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        deleted = client.post(
            "/api/privacy/delete-all", headers=headers
        ).json()["deleted"]
        assert deleted["documents"] == 1
        assert deleted["transactions"] == 1
        assert client.get("/api/auth/me").status_code == 200
        with db_sessionmaker() as db:
            assert db.query(Document).count() == 0
            assert db.query(ImportRow).count() == 0
            assert db.query(Transaction).count() == 0
        deleted = client.post(
            "/api/privacy/delete-all", headers=headers
        ).json()["deleted"]
        assert deleted["documents"] == 0

    def test_delete_account_requires_password_and_wipes_owner(self, client, db_sessionmaker):
        _, headers = start_private_session(client)
        response = client.request("DELETE",
            "/api/account", json={"password": "whatever"}, headers=headers
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "account_required"
        register_body = client.post(
            "/api/auth/register",
            json={"email": "del@example.com", "password": "0123456789ab"},
            headers=headers,
        ).json()
        headers = {"X-CSRF-Token": register_body["csrf_token"]}
        response = client.request("DELETE",
            "/api/account", json={"password": "wrongwrong1"}, headers=headers
        )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "invalid_password"
        response = client.request("DELETE",
            "/api/account", json={"password": "0123456789ab"}, headers=headers
        )
        assert response.status_code == 204
        assert client.get("/api/auth/me").status_code == 401
        with db_sessionmaker() as db:
            assert db.query(Owner).count() == 0

    def test_audit_log_owner_scoped_and_limited(self, client):
        _, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        events = client.get("/api/audit").json()["events"]
        assert any(event["action"] == "document.uploaded" for event in events)
        for event in events:
            detail = str(event["detail"]).lower()
            assert "email" not in detail
            assert "narration" not in detail
        limited = client.get("/api/audit?limit=1").json()["events"]
        assert len(limited) == 1


class TestIsolation:
    def test_two_owners_are_isolated_across_document_and_privacy_apis(
        self, client, app
    ):
        _, headers_a = start_private_session(client)
        upload = upload_file(client, headers_a, STANDARD / "bank.xlsx")
        assert upload.status_code == 201, upload.text
        document_id = upload.json()["document"]["id"]
        row_id = upload.json()["rows"][0]["id"]

        with TestClient(app, raise_server_exceptions=False) as other:
            _, headers_b = start_private_session(other)
            assert other.get(f"/api/documents/{document_id}").status_code == 404
            assert other.get(f"/api/documents/{document_id}/rows").status_code == 404
            assert other.patch(
                f"/api/documents/{document_id}/rows/{row_id}",
                json={"cells": {"narration": "cross-owner"}},
                headers=headers_b,
            ).status_code == 404
            assert other.post(
                f"/api/documents/{document_id}/confirm", headers=headers_b
            ).status_code == 404
            assert other.delete(
                f"/api/documents/{document_id}", headers=headers_b
            ).status_code == 404
            summary_b = other.get("/api/privacy/summary").json()
            assert summary_b["counts"]["documents"] == 0
            assert summary_b["counts"]["import_rows"] == 0
            assert summary_b["counts"]["transactions"] == 0
            assert other.get("/api/audit").json()["events"] == []
            deleted_b = other.post(
                "/api/privacy/delete-all", headers=headers_b
            ).json()["deleted"]
            assert deleted_b["documents"] == 0
            assert deleted_b["import_rows"] == 0
            assert deleted_b["transactions"] == 0

        assert client.get(f"/api/documents/{document_id}").status_code == 200
        assert client.post(
            f"/api/documents/{document_id}/confirm", headers=headers_a
        ).status_code == 200
        summary_a = client.get("/api/privacy/summary").json()
        assert summary_a["counts"]["documents"] == 1
        assert summary_a["counts"]["transactions"] == 1


class TestPurge:
    def test_purge_expired_private_owner_and_idempotent(self, client, db_sessionmaker):
        body, headers = start_private_session(client)
        upload_file(client, headers, STANDARD / "bank.xlsx")
        past = datetime.now(UTC) - timedelta(hours=1)
        with db_sessionmaker() as db:
            owner = db.query(Owner).first()
            document = db.query(Document).first()
            owner.expires_at = past.replace(tzinfo=None)
            document.expires_at = past.replace(tzinfo=None)
            db.commit()
        fresh = db_sessionmaker()
        result = purge_expired(fresh)
        fresh.close()
        assert result["owners"] >= 1
        assert result["documents"] >= 1
        assert client.get("/api/auth/me").status_code == 401
        with db_sessionmaker() as db:
            assert db.query(Owner).count() == 0
            assert db.query(Document).count() == 0
        fresh = db_sessionmaker()
        result2 = purge_expired(fresh)
        fresh.close()
        assert result2["owners"] == 0
        assert result2["documents"] == 0


class TestLogging:
    def test_pii_redaction_filter(self):
        record = logging.LogRecord(
            "app",
            logging.INFO,
            "f",
            1,
            "user a@b.com has account 123456789012 and token abc",
            None,
            None,
        )
        PIIRedactionFilter().filter(record)
        text = record.getMessage()
        assert "a@b.com" not in text
        assert "123456789012" not in text
        assert "[redacted-email]" in text
        assert "[redacted-number]" in text


class TestHeaders:
    def test_security_headers(self, client):
        response = client.get("/api/health")
        assert response.status_code == 200
        assert "Content-Security-Policy" in response.headers
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["Referrer-Policy"] == "no-referrer"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["Cache-Control"] == "no-store"
        assert "Access-Control-Allow-Origin" not in response.headers
