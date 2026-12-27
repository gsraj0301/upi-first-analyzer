"""Safe PDF opening, page caps, and in-memory password handling."""

from __future__ import annotations

import io
from collections.abc import Iterator
from contextlib import contextmanager

from pypdf import PdfReader

from app.processing.errors import (
    NO_TRANSACTIONS_FOUND,
    PARSE_FAILED,
    PDF_PASSWORD_INVALID,
    PDF_PASSWORD_REQUIRED,
    TOO_MANY_PAGES,
    FileProcessingError,
)
from app.processing.limits import MAX_PDF_PAGES


@contextmanager
def open_statement_pdf(
    data: bytes,
    *,
    password: str | None = None,
    max_pages: int = MAX_PDF_PAGES,
) -> Iterator[object]:
    """Yield a pdfplumber PDF after validating structure, password and page cap.

    PDF bytes and password stay in memory. Password values are never included in
    error messages/details or logs.
    """
    if not data:
        raise FileProcessingError(PARSE_FAILED, "uploaded PDF is empty")

    effective_password = password if password else None
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            if effective_password is None:
                try:
                    result = reader.decrypt("")
                except Exception:
                    result = 0
                if not result:
                    raise FileProcessingError(
                        PDF_PASSWORD_REQUIRED,
                        "this PDF is password-protected",
                    )
            else:
                try:
                    result = reader.decrypt(effective_password)
                except Exception as exc:
                    raise FileProcessingError(
                        PDF_PASSWORD_INVALID, "the PDF password was incorrect"
                    ) from exc
                if not result:
                    raise FileProcessingError(
                        PDF_PASSWORD_INVALID, "the PDF password was incorrect"
                    )
        page_count = len(reader.pages)
        if page_count <= 0:
            raise FileProcessingError(PARSE_FAILED, "PDF contains no pages")
        if page_count > max_pages:
            raise FileProcessingError(
                TOO_MANY_PAGES,
                f"PDF has {page_count} pages; the limit is {max_pages}",
            )
    except FileProcessingError:
        raise
    except Exception as exc:
        raise FileProcessingError(PARSE_FAILED, "could not read PDF document") from exc

    try:
        import pdfplumber
        from pdfminer.pdfdocument import PDFPasswordIncorrect
    except Exception as exc:  # pragma: no cover - dependency is pinned
        raise FileProcessingError(PARSE_FAILED, "PDF support is unavailable") from exc

    try:
        with pdfplumber.open(io.BytesIO(data), password=effective_password) as pdf:
            yield pdf
    except PDFPasswordIncorrect as exc:
        code = PDF_PASSWORD_INVALID if effective_password is not None else PDF_PASSWORD_REQUIRED
        message = (
            "the PDF password was incorrect"
            if effective_password is not None
            else "this PDF is password-protected"
        )
        raise FileProcessingError(code, message) from exc
    except FileProcessingError:
        raise
    except Exception as exc:
        raise FileProcessingError(PARSE_FAILED, "could not extract text from PDF") from exc


def page_lines(page, *, x_tolerance: float = 2, y_tolerance: float = 3) -> list[str]:
    """Extract clean text lines from one pdfplumber page."""
    try:
        text = page.extract_text(x_tolerance=x_tolerance, y_tolerance=y_tolerance) or ""
    except Exception as exc:
        raise FileProcessingError(PARSE_FAILED, "could not extract text from PDF page") from exc
    return [line.strip() for line in text.splitlines() if line.strip()]


def ensure_pdf_has_text(pdf) -> None:
    if not getattr(pdf, "pages", None):
        raise FileProcessingError(NO_TRANSACTIONS_FOUND, "PDF contains no pages")
