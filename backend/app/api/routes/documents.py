"""Document upload, preview, row edit, confirm and delete routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_auth, purge_db, require_csrf
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import check_rate_limit
from app.processing.errors import FileProcessingError
from app.services import documents as doc_service
from app.services.auth import ensure_consent

router = APIRouter(tags=["documents"])


class RowPatchRequest(BaseModel):
    cells: dict | None = None
    status: str | None = None


@router.post("/documents", status_code=201)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    kind: str = Form(...),
    provider: str = Form("auto"),
    consent_version: str | None = Form(None),
    pdf_password: str | None = Form(None),
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    check_rate_limit(
        f"upload:owner:{ctx.owner.id}", settings.rate_limit_upload_per_minute, 60
    )
    pdf_password_key = f"pdf_password:owner:{ctx.owner.id}"
    if pdf_password:
        # Peek only: once two wrong guesses were recorded the window locks
        # further password attempts (including a correct guess) for 10 minutes.
        check_rate_limit(pdf_password_key, limit=2, window_seconds=600, record=False)
    existing_count = (
        db.query(func.count(doc_service.Document.id))
        .filter(doc_service.Document.owner_id == ctx.owner.id)
        .scalar()
        or 0
    )
    if existing_count >= settings.max_documents_per_owner:
        raise AppError(
            422,
            "too_many_documents",
            f"You can keep up to {settings.max_documents_per_owner} documents at a time. "
            "Delete one in your privacy centre before uploading another.",
        )
    ensure_consent(db, ctx.owner, consent_version, settings)

    filename = file.filename or "upload"
    try:
        data = await file.read(settings.max_upload_bytes + 1)
    finally:
        await file.close()
    if len(data) > settings.max_upload_bytes:
        raise doc_service.plain_error(
            FileProcessingError("file_too_large", "upload exceeds cap")
        )
    if not data:
        raise doc_service.plain_error(FileProcessingError("parse_failed", "empty upload"))
    try:
        document, pairs, summary, receipt = doc_service.create_document(
            db,
            ctx.owner,
            settings,
            kind=kind,
            provider=provider,
            filename=filename,
            data=data,
            pdf_password=pdf_password,
        )
    except AppError as exc:
        db.rollback()
        if exc.code == "pdf_password_invalid":
            check_rate_limit(pdf_password_key, limit=2, window_seconds=600)
        raise
    rows_payload = [
        doc_service.serialize_row(row, txn) for row, txn in pairs
    ]
    return {
        "document": doc_service.serialize_document(document),
        "rows": rows_payload,
        "issues_summary": summary,
        "privacy_receipt": receipt,
    }


@router.get("/documents/{document_id}")
def get_document(
    document_id: str,
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    document = doc_service.get_owned_document(db, ctx.owner, document_id)
    return doc_service.serialize_full_document(db, document)


@router.get("/documents/{document_id}/stats")
def get_document_stats(
    document_id: str,
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    return doc_service.document_stats(db, ctx.owner, document_id)


@router.get("/documents/{document_id}/rows")
def list_document_rows(
    document_id: str,
    status: str | None = Query(None),
    ctx: AuthContext = Depends(get_auth),
    db: Session = Depends(purge_db),
) -> dict:
    rows = doc_service.list_rows(db, ctx.owner, document_id, status)
    return {"document_id": document_id, "rows": rows}


@router.patch("/documents/{document_id}/rows/{row_id}")
def patch_document_row(
    document_id: str,
    row_id: str,
    body: RowPatchRequest,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    row_payload, summary, document = doc_service.patch_row(
        db,
        ctx.owner,
        document_id,
        row_id,
        cells=body.cells,
        status=body.status,
    )
    return {
        "row": row_payload,
        "checks": row_payload["checks"],
        "document": doc_service.serialize_document(document),
        "issues_summary": summary,
    }


@router.post("/documents/{document_id}/confirm")
def confirm_document(
    document_id: str,
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> dict:
    document = doc_service.confirm_document(db, ctx.owner, document_id)
    return doc_service.serialize_full_document(db, document)


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(
    document_id: str,
    force: bool = Query(False),
    ctx: AuthContext = Depends(require_csrf),
    db: Session = Depends(purge_db),
) -> Response:
    doc_service.delete_document(db, ctx.owner, document_id, force=force)
    return Response(status_code=204)
