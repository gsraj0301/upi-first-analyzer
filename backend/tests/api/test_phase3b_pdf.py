"""Phase 3b API tests: PDF uploads, password flow and attempt limits."""

from __future__ import annotations

from pathlib import Path

from tools.synth.pdf_writers import SYNTH_PDF_PASSWORD

from tests.conftest import start_private_session, upload_file

PDF_FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "pdf"
PDF_EXTRA = Path(__file__).resolve().parents[1] / "fixtures" / "pdf_extra"


class TestPdfUpload:
    def test_upload_bank_pdf(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client, headers, PDF_FIXTURES / "happy_exact_ref" / "bank.pdf"
        )
        assert response.status_code == 201, response.text
        body = response.json()
        doc = body["document"]
        assert doc["parser_id"] == "hdfc_pdf"
        assert doc["parser_version"] == "1.0"
        assert doc["provider"] == "hdfc"
        assert doc["row_count"] == 1
        assert doc["account_masked"] == "7679"
        assert doc["period_start"] == "2026-11-01"
        assert doc["period_end"] == "2026-11-30"
        assert len(body["rows"]) == 1
        assert "pdf_password" in body["privacy_receipt"]["not_stored"]

    def test_upload_gpay_pdf(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client,
            headers,
            PDF_FIXTURES / "happy_exact_ref" / "upi.pdf",
            kind="upi_report",
        )
        assert response.status_code == 201, response.text
        body = response.json()
        doc = body["document"]
        assert doc["parser_id"] == "gpay_pdf"
        assert doc["parser_version"] == "1.0"
        assert doc["provider"] == "gpay"
        assert doc["row_count"] == 1
        assert doc["period_start"] == "2026-11-01"
        assert doc["period_end"] == "2026-11-30"
        row = body["rows"][0]
        assert row["cells"]["upi_ref"] == "UPI reference number: 412345678901"
        assert row["txn"]["app_status"] == "success"

    def test_upload_bank_pdf_with_gpay_provider_mismatch(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client,
            headers,
            PDF_FIXTURES / "happy_exact_ref" / "bank.pdf",
            provider="gpay",
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "provider_mismatch"

    def test_upload_corrupt_pdf_is_plain_422(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client,
            headers,
            PDF_EXTRA / "not_gpay.pdf",
            kind="upi_report",
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "not_a_statement"


class TestPdfPassword:
    def test_password_flow_with_max_two_attempts(self, client):
        _, headers = start_private_session(client)
        path = PDF_FIXTURES / "password_pdf" / "upi.pdf"

        response = upload_file(client, headers, path, kind="upi_report")
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "pdf_password_required"

        response = upload_file(
            client, headers, path, kind="upi_report", pdf_password="wrong-one"
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "pdf_password_invalid"

        response = upload_file(
            client, headers, path, kind="upi_report", pdf_password="wrong-two"
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "pdf_password_invalid"

        response = upload_file(
            client, headers, path, kind="upi_report", pdf_password=SYNTH_PDF_PASSWORD
        )
        assert response.status_code == 429, response.text
        assert response.json()["error"]["code"] == "rate_limited"
        assert response.headers.get("Retry-After")

    def test_encrypted_pdf_with_correct_password(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client,
            headers,
            PDF_EXTRA / "gpay_encrypted.pdf",
            kind="upi_report",
            pdf_password=SYNTH_PDF_PASSWORD,
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["document"]["parser_id"] == "gpay_pdf"
        assert body["document"]["row_count"] == 1
        assert "pdf_password" in body["privacy_receipt"]["not_stored"]

    def test_encrypted_bank_pdf_with_correct_password(self, client):
        _, headers = start_private_session(client)
        response = upload_file(
            client,
            headers,
            PDF_EXTRA / "hdfc_encrypted.pdf",
            pdf_password=SYNTH_PDF_PASSWORD,
        )
        assert response.status_code == 201, response.text
        doc = response.json()["document"]
        assert doc["parser_id"] == "hdfc_pdf"
        assert doc["row_count"] == 1
