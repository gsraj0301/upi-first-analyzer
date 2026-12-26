"""Logging helpers: redact PII patterns from application log records."""

from __future__ import annotations

import logging
import re

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_LONG_DIGITS_RE = re.compile(r"\b\d{10,}\b")
_SECRET_RE = re.compile(r"(?i)(bearer\s+|password[=:]\s*|token[=:]\s*|secret[=:]\s*)\S+")
_INSTALLED = False


def redact_pii(text: str) -> str:
    text = _EMAIL_RE.sub("[redacted-email]", text)
    text = _LONG_DIGITS_RE.sub("[redacted-number]", text)
    text = _SECRET_RE.sub(lambda m: m.group(1) + "[redacted]", text)
    return text


class PIIRedactionFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:
            message = str(record.msg)
        record.msg = redact_pii(message)
        record.args = ()
        return True


def install_pii_log_filter() -> None:
    global _INSTALLED
    if _INSTALLED:
        return
    pii_filter = PIIRedactionFilter()
    root = logging.getLogger()
    loggers = [root, logging.getLogger("uvicorn"), logging.getLogger("uvicorn.access"),
               logging.getLogger("uvicorn.error")]
    for logger in loggers:
        logger.addFilter(pii_filter)
        for handler in logger.handlers:
            handler.addFilter(pii_filter)
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.addFilter(pii_filter)
        root.addHandler(handler)
        root.setLevel(logging.INFO)
    _INSTALLED = True
