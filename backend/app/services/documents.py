"""Upload, persist, preview, edit, confirm and delete statement documents."""

from __future__ import annotations

import csv
import io
import json
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import func, inspect, text
from sqlalchemy.orm import Session

from app.analysis.categories import CATEGORY_LABELS
from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import hmac_sha256, iso_utc, utcnow
from app.models.entities import Document, ImportRow, Owner, Transaction
from app.processing.errors import FileProcessingError
from app.processing.limits import MAX_ROWS
from app.processing.normalizers import parse_bank_row, parse_date, parse_upi_row
from app.processing.pipeline import (
    process_bank_document,
    process_upi_pdf,
    process_upi_structured,
)
from app.processing.validators.balance import validate_balance_chain
from app.processing.validators.rows import validate_rows
from app.schemas.common import RowStatus
from app.schemas.table import NormTxn, ProcessedDocument, ProcessedRow, RowCheck, StatementMeta
from app.services.audit import log_audit

KINDS = ("bank_statement", "upi_report")
PROVIDERS = ("auto", "hdfc", "gpay", "generic")

ALLOWED_FIELDS = {
    "bank_statement": {
        "date",
        "narration",
        "ref",
        "value_date",
        "withdrawal",
        "deposit",
        "amount",
        "dr_cr",
        "balance",
    },
    "upi_report": {
        "date",
        "time",
        "detail",
        "upi_ref",
        "bank_hint",
        "remark",
        "status",
        "direction",
    },
}

_PLAIN_MESSAGES = {
    "file_too_large": (
        "That file is larger than the 10 MB limit. "
        "Please upload a smaller statement."
    ),
    "too_many_rows": (
        "That file has more than 5,000 transaction rows. "
        "Please split the statement and upload the "
        "parts separately."
    ),
    "unsupported_file_type": (
        "That file type isn't supported here. Upload an HDFC "
        "Excel/CSV/PDF bank statement or a GPay CSV/JSON/PDF "
        "report."
    ),
    "no_transactions_found": (
        "No transactions were found in that statement. Check that you uploaded the right file."
    ),
    "header_not_found": (
        "We couldn't find the transaction table header. "
        "Make sure this is a complete HDFC statement export."
    ),
    "not_a_statement": (
        "This file doesn't look like a supported statement. Check the file and try again."
    ),
    "provider_mismatch": (
        "The selected provider doesn't match this file. "
        "Choose Auto-detect or the correct provider and try again."
    ),
    "parse_failed": (
        "We couldn't read that file. It may be damaged or in an unexpected format."
    ),
    "too_many_pages": (
        "That PDF has too many pages. Please split the statement and upload the parts "
        "separately."
    ),
    "pdf_password_required": (
        "This PDF is password-protected. Enter the PDF password and try again."
    ),
    "pdf_password_invalid": (
        "The PDF password was incorrect. Check the password and try again."
    ),
}


def plain_error(exc: FileProcessingError) -> AppError:
    message = _PLAIN_MESSAGES.get(
        exc.code, "We couldn't process that file. Check the format and try again."
    )
    return AppError(422, exc.code, message)


def _stringify(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    return str(value).strip()


def _parse_upi_structured_upload(data: bytes, filename: str) -> ProcessedDocument:
    try:
        text_data = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text_data = data.decode("cp1252")
        except UnicodeDecodeError as exc:
            raise FileProcessingError(
                "parse_failed", "could not decode structured UPI file"
            ) from exc
    stripped = text_data.lstrip()
    name_lower = filename.lower()
    is_json = name_lower.endswith(".json") or stripped.startswith("{") or stripped.startswith("[")

    rows_cells: list[dict[str, str]] = []
    meta: dict = {}
    if is_json:
        try:
            payload = json.loads(text_data)
        except json.JSONDecodeError as exc:
            raise FileProcessingError("parse_failed", "invalid JSON in UPI report") from exc
        if isinstance(payload, list):
            raw_rows = payload
        elif isinstance(payload, dict) and isinstance(payload.get("rows"), list):
            raw_rows = payload["rows"]
            raw_meta = payload.get("meta")
            meta = raw_meta if isinstance(raw_meta, dict) else {}
        else:
            raise FileProcessingError("not_a_statement", "JSON is not a structured UPI report")
        if len(raw_rows) > MAX_ROWS:
            raise FileProcessingError("too_many_rows", f"more than {MAX_ROWS} rows")
        for raw in raw_rows:
            if not isinstance(raw, dict):
                raise FileProcessingError("parse_failed", "UPI row is not an object")
            cells = {str(k): _stringify(v) for k, v in raw.items()}
            if any(cells.values()):
                rows_cells.append(cells)
        if not rows_cells:
            raise FileProcessingError("no_transactions_found", "no UPI rows found")
    else:
        try:
            reader = csv.DictReader(io.StringIO(text_data))
            fieldnames = [name.strip() for name in (reader.fieldnames or [])]
        except csv.Error as exc:
            raise FileProcessingError("parse_failed", "invalid CSV UPI report") from exc
        lowered = {name.lower(): name for name in fieldnames}
        if "date" not in lowered or "detail" not in lowered:
            raise FileProcessingError("header_not_found", "UPI CSV header missing date/detail")
        for raw in reader:
            if raw is None:
                continue
            cells = {}
            for key, value in raw.items():
                if key is None:
                    continue
                cells[key.strip().lower()] = _stringify(value)
            if any(cells.values()):
                rows_cells.append(cells)
            if len(rows_cells) > MAX_ROWS:
                raise FileProcessingError("too_many_rows", f"more than {MAX_ROWS} rows")
        if not rows_cells:
            raise FileProcessingError("no_transactions_found", "no UPI rows found")
        parsed_dates = [d for d in (parse_date(r.get("date", "")) for r in rows_cells) if d]
        if parsed_dates and "period_start" not in meta:
            meta = {
                **meta,
                "period_start": min(parsed_dates).isoformat(),
                "period_end": max(parsed_dates).isoformat(),
            }
    return process_upi_structured(rows_cells, meta)


def parse_upload(
    kind: str,
    provider: str,
    filename: str,
    data: bytes,
    *,
    pdf_password: str | None = None,
) -> ProcessedDocument:
    if kind not in KINDS:
        raise AppError(
            422,
            "unsupported_kind",
            "Choose either a bank statement or a UPI report.",
        )
    if provider not in PROVIDERS:
        raise AppError(422, "invalid_provider", "Choose Auto-detect or a supported provider.")
    if not data:
        raise AppError(422, "parse_failed", _PLAIN_MESSAGES["parse_failed"])
    extension = Path(filename).suffix.lower()
    allowed_extensions = (
        {".xls", ".xlsx", ".csv", ".pdf"}
        if kind == "bank_statement"
        else {".json", ".csv", ".pdf"}
    )
    if extension not in allowed_extensions:
        raise AppError(
            422,
            "unsupported_file_type",
            _PLAIN_MESSAGES["unsupported_file_type"],
        )
    if extension != ".pdf" and data.startswith(b"%PDF-"):
        raise AppError(
            422,
            "unsupported_file_type",
            _PLAIN_MESSAGES["unsupported_file_type"],
        )
    try:
        if kind == "bank_statement":
            if provider not in ("auto", "hdfc"):
                raise FileProcessingError(
                    "provider_mismatch", "provider is not supported for bank statements"
                )
            return process_bank_document(
                data, filename, provider=provider, password=pdf_password
            )
        if provider not in ("auto", "gpay"):
            raise FileProcessingError(
                "provider_mismatch", "provider is not supported for UPI reports"
            )
        if extension == ".pdf":
            return process_upi_pdf(data, password=pdf_password)
        return _parse_upi_structured_upload(data, filename)
    except FileProcessingError as exc:
        raise plain_error(exc) from exc


def check_to_dict(check: RowCheck) -> dict:
    return {
        "rule_id": check.rule_id,
        "code": check.code,
        "severity": check.severity.value,
        "message": check.message,
        "fields": list(check.fields),
    }


def _public_cells(cells: dict) -> dict[str, str]:
    return {
        key: value
        for key, value in (cells or {}).items()
        if not str(key).startswith("__") and value is not None
    }


def serialize_txn(txn: Transaction | None) -> dict | None:
    if txn is None:
        return None
    return {
        "id": txn.id,
        "source_side": txn.source_side,
        "txn_date": txn.txn_date.isoformat() if txn.txn_date else None,
        "txn_time": txn.txn_time.isoformat(timespec="seconds") if txn.txn_time else None,
        "direction": txn.direction,
        "amount_paise": txn.amount_paise,
        "balance_after_paise": txn.balance_after_paise,
        "narration_raw": txn.narration_raw,
        "channel": txn.channel,
        "ref_id": txn.ref_id,
        "ref_quality": txn.ref_quality,
        "vpa": txn.vpa,
        "counterparty": txn.counterparty,
        "remarks": txn.remarks,
        "linked_account_hint": txn.linked_account_hint,
        "app_status": txn.app_status,
        "txn_type": txn.txn_type,
        "is_fee": txn.is_fee,
        "fee_type": txn.fee_type,
        "category_id": txn.category_id,
        "category_source": txn.category_source,
        "category_rule": txn.category_rule,
    }


def serialize_row(import_row: ImportRow, txn: Transaction | None) -> dict:
    return {
        "id": import_row.id,
        "row_index": import_row.row_index,
        "ordinal": import_row.row_index + 1,
        "status": import_row.status,
        "cells": _public_cells(import_row.cells_json or {}),
        "checks": list(import_row.checks_json or []),
        "txn": serialize_txn(txn),
    }


def serialize_document(document: Document) -> dict:
    return {
        "id": document.id,
        "kind": document.kind,
        "provider": document.provider,
        "period_start": document.period_start.isoformat() if document.period_start else None,
        "period_end": document.period_end.isoformat() if document.period_end else None,
        "account_masked": document.account_masked,
        "status": document.status,
        "row_count": document.row_count,
        "parser_id": document.parser_id,
        "parser_version": document.parser_version,
        "ruleset_version": document.ruleset_version,
        "created_at": iso_utc(document.created_at),
        "expires_at": iso_utc(document.expires_at),
    }


def document_rows(db: Session, document_id: str) -> list[tuple[ImportRow, Transaction | None]]:
    rows = (
        db.query(ImportRow)
        .filter(ImportRow.document_id == document_id)
        .order_by(ImportRow.row_index.asc())
        .all()
    )
    txns = {
        txn.import_row_id: txn
        for txn in db.query(Transaction).filter(Transaction.document_id == document_id).all()
    }
    return [(row, txns.get(row.id)) for row in rows]


def issue_summary(document: Document, pairs: list[tuple[ImportRow, Transaction | None]]) -> dict:
    errors = 0
    warnings = 0
    flagged_rows = 0
    balance_chain = "not_applicable"
    if document.kind == "bank_statement":
        balance_chain = "ok"
    for row, _txn in pairs:
        if row.status == "skipped":
            continue
        checks = row.checks_json or []
        if checks:
            flagged_rows += 1
        for check in checks:
            severity = check.get("severity")
            if severity == "error":
                errors += 1
            elif severity == "warn":
                warnings += 1
            rule_id = check.get("rule_id")
            if document.kind == "bank_statement":
                if rule_id == "V04" and severity == "error":
                    balance_chain = "mismatch"
                elif rule_id == "V05" and severity == "warn" and balance_chain == "ok":
                    balance_chain = "unverified"
    return {
        "errors": errors,
        "warnings": warnings,
        "flagged_rows": flagged_rows,
        "total_rows": len(pairs),
        "balance_chain": balance_chain,
    }


def _txn_values(txn: NormTxn) -> dict:
    return {
        "source_side": txn.source_side.value,
        "txn_date": txn.txn_date,
        "txn_time": txn.txn_time,
        "direction": txn.direction.value if txn.direction else None,
        "amount_paise": txn.amount_paise,
        "balance_after_paise": txn.balance_after_paise,
        "narration_raw": txn.narration_raw,
        "channel": txn.channel.value,
        "ref_id": txn.ref_id,
        "ref_quality": txn.ref_quality.value,
        "vpa": txn.vpa,
        "counterparty": txn.counterparty,
        "remarks": txn.remarks,
        "linked_account_hint": txn.linked_account_hint,
        "app_status": txn.app_status.value if txn.app_status else None,
        "txn_type": txn.txn_type.value,
        "is_fee": txn.is_fee,
        "fee_type": txn.fee_type,
        "fee_candidate_type": txn.fee_candidate_type,
        "category_id": txn.category_id,
        "category_source": txn.category_source,
        "category_rule": txn.category_rule,
    }


def _apply_txn(txn_row: Transaction, norm: NormTxn, now: datetime) -> None:
    for key, value in _txn_values(norm).items():
        setattr(txn_row, key, value)
    txn_row.updated_at = now


def _build_receipt(
    db: Session,
    document: Document,
    *,
    size_bytes: int,
    read_rows: int,
    generated_at: datetime,
) -> dict:
    stored_rows = (
        db.query(func.count(ImportRow.id))
        .filter(ImportRow.document_id == document.id)
        .scalar()
        or 0
    )
    stored_txns = (
        db.query(func.count(Transaction.id))
        .filter(Transaction.document_id == document.id)
        .scalar()
        or 0
    )
    ist = timezone(timedelta(hours=5, minutes=30))
    return {
        "generated_at": iso_utc(generated_at),
        "generated_at_ist": generated_at.replace(tzinfo=UTC)
        .astimezone(ist)
        .isoformat(timespec="seconds"),
        "document_id": document.id,
        "file": {
            "kind": document.kind,
            "provider": document.provider,
            "size_bytes": size_bytes,
            "size_kb": round(size_bytes / 1024, 1),
        },
        "read": {
            "rows": read_rows,
            "period_start": document.period_start.isoformat() if document.period_start else None,
            "period_end": document.period_end.isoformat() if document.period_end else None,
        },
        "stored": {
            "documents": 1,
            "import_rows": int(stored_rows),
            "transactions": int(stored_txns),
        },
        "not_stored": ["uploaded_file", "pdf_password", "full_account_number"],
        "account_masked": document.account_masked,
        "expires_at": iso_utc(document.expires_at),
    }


def create_document(
    db: Session,
    owner: Owner,
    settings: Settings,
    *,
    kind: str,
    provider: str,
    filename: str,
    data: bytes,
    pdf_password: str | None = None,
) -> tuple[Document, list[tuple[ImportRow, Transaction | None]], dict, dict]:
    processed = parse_upload(kind, provider, filename, data, pdf_password=pdf_password)
    now = utcnow()
    if owner.kind == "account":
        expires_at = now + timedelta(days=settings.account_retention_days)
    else:
        expires_at = owner.expires_at or (
            now + timedelta(hours=settings.private_session_ttl_hours)
        )
    statement = processed.meta.statement
    account_masked = statement.account_masked
    account_hmac = (
        hmac_sha256(settings.app_secret, f"{processed.meta.provider}:{account_masked}")
        if account_masked
        else None
    )
    document = Document(
        owner_id=owner.id,
        kind=processed.meta.kind.value,
        provider=processed.meta.provider,
        period_start=statement.period_start,
        period_end=statement.period_end,
        account_masked=account_masked,
        account_hmac=account_hmac,
        file_hmac=hmac_sha256(settings.app_secret, data),
        opening_balance_paise=statement.opening_balance_paise,
        closing_balance_paise=statement.closing_balance_paise,
        status="needs_review"
        if any(row.checks for row in processed.rows)
        else "parsed",
        row_count=len(processed.rows),
        parser_id=processed.meta.parser_id,
        parser_version=processed.meta.parser_version,
        ruleset_version=settings.ruleset_version,
        created_at=now,
        expires_at=expires_at,
    )
    db.add(document)
    db.flush()
    pairs: list[tuple[ImportRow, Transaction | None]] = []
    for processed_row in processed.rows:
        checks = [check_to_dict(check) for check in processed_row.checks]
        import_row = ImportRow(
            owner_id=owner.id,
            document_id=document.id,
            row_index=processed_row.row_index,
            cells_json=dict(processed_row.cells),
            status=processed_row.status.value,
            checks_json=checks,
            created_at=now,
        )
        db.add(import_row)
        db.flush()
        txn_row = None
        if processed_row.txn is not None:
            txn_row = Transaction(
                owner_id=owner.id,
                document_id=document.id,
                import_row_id=import_row.id,
                created_at=now,
                updated_at=now,
                **_txn_values(processed_row.txn),
            )
            db.add(txn_row)
        pairs.append((import_row, txn_row))
    db.flush()
    receipt = _build_receipt(
        db,
        document,
        size_bytes=len(data),
        read_rows=len(processed.rows),
        generated_at=now,
    )
    summary = issue_summary(document, pairs)
    log_audit(
        db,
        owner.id,
        "document.uploaded",
        "document",
        document.id,
        {
            "kind": document.kind,
            "provider": document.provider,
            "rows": document.row_count,
            "errors": summary["errors"],
            "warnings": summary["warnings"],
            "receipt": receipt,
        },
    )
    db.commit()
    return document, pairs, summary, receipt


def get_owned_document(db: Session, owner: Owner, document_id: str) -> Document:
    document = (
        db.query(Document)
        .filter(Document.id == document_id, Document.owner_id == owner.id)
        .first()
    )
    if document is None:
        raise AppError(404, "not_found", "Document not found.")
    return document


def _recompute_rows(
    db: Session, document: Document, *, edited_row_id: str | None = None
) -> None:
    rows = (
        db.query(ImportRow)
        .filter(ImportRow.document_id == document.id)
        .order_by(ImportRow.row_index.asc())
        .all()
    )
    txns = {
        txn.import_row_id: txn
        for txn in db.query(Transaction).filter(Transaction.document_id == document.id).all()
    }
    meta = StatementMeta(
        period_start=document.period_start,
        period_end=document.period_end,
        account_masked=document.account_masked,
        opening_balance_paise=document.opening_balance_paise,
        closing_balance_paise=document.closing_balance_paise,
    )
    parsed: list[tuple[ImportRow, ProcessedRow]] = []
    for import_row in rows:
        cells = {
            str(key): str(value)
            for key, value in (import_row.cells_json or {}).items()
            if not str(key).startswith("__") and value is not None
        }
        if import_row.status == "skipped":
            parsed.append((import_row, ProcessedRow(
                row_index=import_row.row_index,
                cells=cells,
                txn=None,
                checks=(),
                status=RowStatus.ok,
            )))
            continue
        if document.kind == "bank_statement":
            processed_row = parse_bank_row(cells, import_row.row_index)
        else:
            processed_row = parse_upi_row(cells, import_row.row_index)
        parsed.append((import_row, processed_row))

    active_rows = [row for _ir, row in parsed if row.txn is not None or row.checks]
    checks_by_row: dict[int, tuple[RowCheck, ...]] = {}
    if active_rows:
        checks_by_row.update(validate_rows(active_rows, meta))
        if document.kind == "bank_statement":
            checks_by_row.update(validate_balance_chain(active_rows, meta))

    now = utcnow()
    for import_row, processed_row in parsed:
        if import_row.status == "skipped":
            import_row.checks_json = []
            import_row.status = "skipped"
            existing = txns.get(import_row.id)
            if existing is not None:
                db.delete(existing)
            continue
        extra = checks_by_row.get(import_row.row_index, ())
        checks = list(processed_row.checks) + list(extra)
        import_row.checks_json = [check_to_dict(check) for check in checks]
        import_row.status = "flagged" if checks else "ok"
        txn = processed_row.txn
        existing = txns.get(import_row.id)
        if txn is None:
            if existing is not None:
                db.delete(existing)
            continue
        if existing is None:
            existing = Transaction(
                owner_id=document.owner_id,
                document_id=document.id,
                import_row_id=import_row.id,
                created_at=now,
                updated_at=now,
                **_txn_values(txn),
            )
            db.add(existing)
            txns[import_row.id] = existing
        else:
            _apply_txn(existing, txn, now)

    active_checks = [
        check
        for import_row, processed_row in parsed
        if import_row.status != "skipped"
        for check in (list(processed_row.checks) + list(checks_by_row.get(
            import_row.row_index, ()
        )))
    ]
    if document.status != "confirmed":
        document.status = "needs_review" if active_checks else "parsed"


def serialize_full_document(db: Session, document: Document) -> dict:
    pairs = document_rows(db, document.id)
    return {
        "document": serialize_document(document),
        "issues_summary": issue_summary(document, pairs),
    }


def document_stats(db: Session, owner: Owner, document_id: str) -> dict:
    """Per-document statistics for the dashboard (no reconciliation needed).

    Categories are normally assigned during reconciliation. They are applied
    here on demand so single-file stats are useful right after upload.
    """
    from app.services import categories as category_service

    document = get_owned_document(db, owner, document_id)

    # Apply current category rules to stored transactions. Explicit manual
    # overrides stay untouched (see recalculate_owner_categories).
    if category_service.recalculate_owner_categories(db, owner):
        db.commit()

    rows = (
        db.query(Transaction)
        .join(ImportRow, Transaction.import_row_id == ImportRow.id)
        .filter(
            Transaction.owner_id == owner.id,
            Transaction.document_id == document.id,
            ImportRow.status != "skipped",
        )
        .all()
    )

    debit_total = 0
    credit_total = 0
    category_totals: dict[str, dict[str, int]] = {}
    for txn in rows:
        amount = txn.amount_paise or 0
        if txn.direction == "debit":
            debit_total += amount
        elif txn.direction == "credit":
            credit_total += amount
        category_id = txn.category_id
        if category_id not in CATEGORY_LABELS:
            category_id = "other"
        bucket = category_totals.setdefault(
            category_id, {"count": 0, "debit_paise": 0, "credit_paise": 0}
        )
        bucket["count"] += 1
        if txn.direction == "debit":
            bucket["debit_paise"] += amount
        elif txn.direction == "credit":
            bucket["credit_paise"] += amount

    for bucket in category_totals.values():
        bucket["net_paise"] = bucket["credit_paise"] - bucket["debit_paise"]

    pairs = document_rows(db, document.id)
    return {
        "document": serialize_document(document),
        "issues_summary": issue_summary(document, pairs),
        "stats": {
            "transaction_count": len(rows),
            "debit_total_paise": debit_total,
            "credit_total_paise": credit_total,
            "net_paise": credit_total - debit_total,
            "category_totals": dict(sorted(category_totals.items())),
        },
    }


def list_rows(
    db: Session, owner: Owner, document_id: str, status_filter: str | None = None
) -> list[dict]:
    document = get_owned_document(db, owner, document_id)
    if status_filter not in (None, "", "all", "flagged"):
        raise AppError(422, "invalid_filter", "Status filter must be 'flagged' or 'all'.")
    pairs = document_rows(db, document.id)
    if status_filter == "flagged":
        pairs = [
            (row, txn)
            for row, txn in pairs
            if row.status != "skipped" and bool(row.checks_json)
        ]
    else:
        pairs = sorted(
            pairs,
            key=lambda item: (
                0 if item[0].status != "skipped" and item[0].checks_json else 1,
                item[0].row_index,
            ),
        )
    return [serialize_row(row, txn) for row, txn in pairs]


def patch_row(
    db: Session,
    owner: Owner,
    document_id: str,
    row_id: str,
    *,
    cells: dict | None,
    status: str | None,
) -> tuple[dict, dict, Document]:
    document = get_owned_document(db, owner, document_id)
    if cells is None and status is None:
        raise AppError(
            422,
            "empty_update",
            "Provide cells to edit or mark the row as skipped.",
        )
    if document.status == "confirmed":
        raise AppError(
            409,
            "document_confirmed",
            "This document is confirmed. Delete it and upload again to make further changes.",
        )
    import_row = (
        db.query(ImportRow)
        .filter(ImportRow.id == row_id, ImportRow.document_id == document.id)
        .first()
    )
    if import_row is None:
        raise AppError(404, "not_found", "Row not found.")
    if status is not None and status != "skipped":
        raise AppError(
            422,
            "invalid_status",
            "Rows can only be marked as skipped. Edit cells to fix flagged rows.",
        )
    if cells is not None:
        if not isinstance(cells, dict):
            raise AppError(422, "invalid_cells", "Cells must be a key/value object.")
        allowed = ALLOWED_FIELDS[document.kind]
        for key, value in cells.items():
            if key not in allowed:
                raise AppError(
                    422,
                    "invalid_field",
                    f"Field '{key}' cannot be edited for this document.",
                    {"allowed_fields": sorted(allowed)},
                )
            if isinstance(value, (dict, list)) or value is None:
                raise AppError(
                    422, "invalid_field", f"Field '{key}' must be a text or number value."
                )
            if len(str(value)) > 2000:
                raise AppError(422, "invalid_field", f"Field '{key}' is too long.")
        merged = dict(import_row.cells_json or {})
        for key, value in cells.items():
            merged[key] = _stringify(value)
        import_row.cells_json = merged
        if import_row.status == "skipped":
            import_row.status = "flagged"
    if status == "skipped":
        import_row.status = "skipped"
    _recompute_rows(db, document, edited_row_id=import_row.id)
    if status == "skipped":
        action = "document.row_skipped"
        detail = {"row_id": import_row.id, "row_index": import_row.row_index}
    else:
        action = "document.row_fixed"
        detail = {
            "row_id": import_row.id,
            "row_index": import_row.row_index,
            "fields": sorted((cells or {}).keys()),
        }
    log_audit(db, owner.id, action, "import_row", import_row.id, detail)
    db.flush()
    txn = (
        db.query(Transaction)
        .filter(Transaction.import_row_id == import_row.id)
        .first()
    )
    row_payload = serialize_row(import_row, txn)
    db.commit()
    pairs = document_rows(db, document.id)
    return row_payload, issue_summary(document, pairs), document


def confirm_document(db: Session, owner: Owner, document_id: str) -> Document:
    document = get_owned_document(db, owner, document_id)
    if document.status == "confirmed":
        return document
    pairs = document_rows(db, document.id)
    errors = []
    for row, _txn in pairs:
        if row.status == "skipped":
            continue
        for check in row.checks_json or []:
            if check.get("severity") == "error":
                errors.append(
                    {
                        "row_index": row.row_index,
                        "rule_id": check.get("rule_id"),
                        "message": check.get("message"),
                    }
                )
    if errors:
        raise AppError(
            409,
            "error_checks_remain",
            "Fix or skip the rows with errors before confirming this document.",
            {"errors": errors[:20], "count": len(errors)},
        )
    document.status = "confirmed"
    log_audit(
        db,
        owner.id,
        "document.confirmed",
        "document",
        document.id,
        {"rows": document.row_count},
    )
    db.commit()
    return document


def delete_document(
    db: Session, owner: Owner, document_id: str, *, force: bool = False
) -> None:
    document = get_owned_document(db, owner, document_id)
    inspector = inspect(db.get_bind())
    if "reconciliation_runs" in inspector.get_table_names():
        count = (
            db.execute(
                text(
                    "SELECT COUNT(*) FROM reconciliation_runs "
                    "WHERE bank_document_id = :doc OR upi_document_id = :doc"
                ),
                {"doc": document.id},
            ).scalar()
            or 0
        )
        if count and not force:
            raise AppError(
                409,
                "document_in_use",
                "This document is used by a reconciliation. Delete the reconciliation first.",
                {"runs": int(count)},
            )
        if count and force:
            db.execute(
                text(
                    "DELETE FROM reconciliation_runs "
                    "WHERE bank_document_id = :doc OR upi_document_id = :doc"
                ),
                {"doc": document.id},
            )
    log_audit(
        db,
        owner.id,
        "document.deleted",
        "document",
        document.id,
        {"kind": document.kind, "provider": document.provider, "rows": document.row_count},
    )
    db.query(Document).filter(
        Document.id == document.id, Document.owner_id == owner.id
    ).delete(synchronize_session=False)
    db.commit()


def delete_all_data(db: Session, owner: Owner) -> dict[str, int]:
    docs = db.query(func.count(Document.id)).filter(Document.owner_id == owner.id).scalar() or 0
    rows = (
        db.query(func.count(ImportRow.id)).filter(ImportRow.owner_id == owner.id).scalar() or 0
    )
    txns = (
        db.query(func.count(Transaction.id))
        .filter(Transaction.owner_id == owner.id)
        .scalar()
        or 0
    )
    from app.models.entities import (
        FeeFinding,
        ReconciliationRun,
        SubscriptionFinding,
        UserCategoryRule,
    )

    rules = (
        db.query(func.count(UserCategoryRule.id))
        .filter(UserCategoryRule.owner_id == owner.id)
        .scalar()
        or 0
    )
    runs = (
        db.query(func.count(ReconciliationRun.id))
        .filter(ReconciliationRun.owner_id == owner.id)
        .scalar()
        or 0
    )
    fees = (
        db.query(func.count(FeeFinding.id))
        .filter(FeeFinding.owner_id == owner.id)
        .scalar()
        or 0
    )
    subs = (
        db.query(func.count(SubscriptionFinding.id))
        .filter(SubscriptionFinding.owner_id == owner.id)
        .scalar()
        or 0
    )
    db.query(Document).filter(Document.owner_id == owner.id).delete(synchronize_session=False)
    db.query(UserCategoryRule).filter(UserCategoryRule.owner_id == owner.id).delete(
        synchronize_session=False
    )
    log_audit(
        db,
        owner.id,
        "privacy.delete_all",
        "owner",
        owner.id,
        {
            "documents": int(docs),
            "import_rows": int(rows),
            "transactions": int(txns),
            "reconciliation_runs": int(runs),
            "fee_findings": int(fees),
            "subscription_findings": int(subs),
            "category_rules": int(rules),
        },
    )
    db.commit()
    return {
        "documents": int(docs),
        "import_rows": int(rows),
        "transactions": int(txns),
        "reconciliation_runs": int(runs),
        "fee_findings": int(fees),
        "subscription_findings": int(subs),
        "category_rules": int(rules),
    }
