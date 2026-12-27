"""File-level processing errors raised before any derived data is persisted."""

from __future__ import annotations


class FileProcessingError(Exception):
    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}

    def __str__(self) -> str:
        return f"{self.code}: {self.message}"


# SPEC.md §9.2 codes
FILE_TOO_LARGE = "file_too_large"
TOO_MANY_ROWS = "too_many_rows"
UNSUPPORTED_FILE_TYPE = "unsupported_file_type"
NO_TRANSACTIONS_FOUND = "no_transactions_found"
HEADER_NOT_FOUND = "header_not_found"
NOT_A_STATEMENT = "not_a_statement"
PROVIDER_MISMATCH = "provider_mismatch"
PARSE_FAILED = "parse_failed"
TOO_MANY_PAGES = "too_many_pages"
PDF_PASSWORD_REQUIRED = "pdf_password_required"
PDF_PASSWORD_INVALID = "pdf_password_invalid"
