"""GPay PDF statement adapter using word/line reconstruction."""

from __future__ import annotations

import re
from datetime import date

from app.processing.errors import (
    NO_TRANSACTIONS_FOUND,
    NOT_A_STATEMENT,
    FileProcessingError,
)
from app.processing.limits import MAX_PDF_PAGES
from app.processing.normalizers.dates import parse_date
from app.processing.pdf.reader import open_statement_pdf, page_lines

_DATE_PREFIX_RE = re.compile(
    r"^(?P<date>"
    r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}"
    r"|\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{2,4}"
    r")\s*(?P<rest>.*)$"
)
_DETAIL_PREFIXES = ("paid to ", "received from ", "self transfer to ")
_CURRENCY_RE = re.compile(r"(?:₹|\brs\.?\s*\d|\binr\s*\d)", re.IGNORECASE)
_DECIMAL_AMOUNT_RE = re.compile(r"\d[\d,]*\.\d{2}\b")
_TIME_REF_RE = re.compile(
    r"^(?P<time>\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\s+"
    r"(?P<ref>UPI\s*reference\s*number\s*:?\s*.+)$",
    re.IGNORECASE,
)
_TIME_ONLY_RE = re.compile(r"^(?P<time>\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)$", re.IGNORECASE)
_REF_ONLY_RE = re.compile(r"^UPI\s*reference\s*number\s*:?\s*(?P<ref>.+)$", re.IGNORECASE)
_STATUS_RE = re.compile(
    r"^status\s*:\s*(?P<status>failed|declined|pending|in progress|success)$",
    re.IGNORECASE,
)
_PAGE_RE = re.compile(r"^Page\s+\d+\s+of\s+\d+$", re.IGNORECASE)
_EMAIL_RE = re.compile(r"^\d{10},\s*\S+@\S+$")
_PERIOD_RANGE_RE = re.compile(
    r"(?P<start>\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{2,4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})"
    r"\s*(?:-|–|to)\s*"
    r"(?P<end>\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{2,4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
    re.IGNORECASE,
)

_IGNORE_PREFIXES = (
    "transaction statement",
    "date & time transaction details amount",
    "note:",
    "received. any payments",
    "any payments transactions and activity deleted",
    "page ",
)


def _normalize_time(raw: str) -> str:
    text = raw.strip().upper()
    if not text:
        return ""
    match = re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?", text)
    if not match:
        return ""
    hour = int(match.group(1))
    minute = int(match.group(2))
    meridiem = match.group(4)
    if meridiem:
        if not 1 <= hour <= 12:
            return ""
        if meridiem == "AM":
            hour = 0 if hour == 12 else hour
        else:
            hour = 12 if hour == 12 else hour + 12
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return ""
    return f"{hour:02d}:{minute:02d}"


def _looks_like_ignored_header_footer(line: str) -> bool:
    low = line.strip().lower()
    if not low:
        return True
    if low.startswith(_IGNORE_PREFIXES):
        return True
    if _PAGE_RE.match(line.strip()) or _EMAIL_RE.match(line.strip()):
        return True
    if "transaction statement period" in low:
        return True
    if low.startswith("date & time"):
        return True
    return False


def _split_remark(line: str) -> tuple[str, str]:
    """Split `bank hint | Paid for ...` while keeping card suffixes in the hint."""
    if "|" not in line:
        return line.strip(), ""
    left, right = line.split("|", 1)
    right_text = right.strip()
    right_low = right_text.lower()
    card_suffix = any(
        token in right_low
        for token in ("credit card", "debit card", "rupay", "visa", "mastercard", "card")
    )
    if right_low.startswith("paid for") or not card_suffix:
        return left.strip(), right_text
    return line.strip(), ""


def _is_bank_line(line: str) -> bool:
    low = line.strip().lower()
    if low.startswith("paid by "):
        return True
    if not low.startswith("paid to "):
        return False
    if _CURRENCY_RE.search(line) or _DECIMAL_AMOUNT_RE.search(line):
        return False
    return bool(
        re.search(r"\b(bank|credit card|debit card|rupay|xx\d{2,}|\d{4})\b", low)
    )


def _new_block(day: str, rest: str, source_ref: str) -> dict[str, object]:
    detail = rest.strip() if rest.strip().lower().startswith(_DETAIL_PREFIXES) else ""
    return {
        "date": day.strip(),
        "detail": detail,
        "time": "",
        "upi_ref": "",
        "bank_hint": "",
        "remark": "",
        "source_ref": source_ref,
    }


def _finalize_block(block: dict[str, object] | None, rows: list[dict[str, str]]) -> None:
    if block is None:
        return
    detail = str(block.get("detail", "")).strip()
    upi_ref = str(block.get("upi_ref", "")).strip()
    bank_hint = str(block.get("bank_hint", "")).strip()
    if not str(block.get("date", "")).strip():
        return
    if not (detail or upi_ref or bank_hint):
        return
    cells = {
        "date": str(block.get("date", "")).strip(),
        "time": str(block.get("time", "")).strip(),
        "detail": detail,
        "upi_ref": upi_ref,
        "bank_hint": bank_hint,
        "remark": str(block.get("remark", "")).strip(),
        "status": str(block.get("status", "")).strip().upper(),
        "__source_ref__": str(block.get("source_ref", "")),
    }
    if rows and _block_key_from_cells(cells) == _block_key_from_cells(rows[-1]):
        return
    rows.append(cells)


def _block_key_from_cells(cells: dict[str, str]) -> tuple:
    return (
        cells.get("date", ""),
        cells.get("detail", ""),
        cells.get("time", ""),
        cells.get("upi_ref", ""),
        cells.get("bank_hint", ""),
        cells.get("remark", ""),
        cells.get("status", ""),
    )


def parse_gpay_pdf(
    data: bytes,
    *,
    password: str | None = None,
    max_pages: int = MAX_PDF_PAGES,
) -> tuple[list[dict[str, str]], dict]:
    """Parse a GPay PDF into UPI canonical cells + metadata."""
    rows: list[dict[str, str]] = []
    current: dict[str, object] | None = None
    source_ref = ""
    saw_text = False
    saw_gpay_marker = False
    period_start: date | None = None
    period_end: date | None = None

    with open_statement_pdf(data, password=password, max_pages=max_pages) as pdf:
        for page_no, page in enumerate(pdf.pages, start=1):
            lines = page_lines(page, x_tolerance=2, y_tolerance=3)
            if lines:
                saw_text = True
            for line_no, line in enumerate(lines, start=1):
                low_line = line.lower()
                if any(
                    marker in low_line
                    for marker in (
                        "transaction statement",
                        "google pay",
                        "gpay",
                        "upi reference",
                    )
                ):
                    saw_gpay_marker = True
                if period_start is None:
                    range_match = _PERIOD_RANGE_RE.search(line)
                    if range_match:
                        parsed_start = parse_date(range_match.group("start"))
                        parsed_end = parse_date(range_match.group("end"))
                        if parsed_start is not None and parsed_end is not None:
                            period_start, period_end = parsed_start, parsed_end
                if _looks_like_ignored_header_footer(line):
                    continue
                source_ref = f"gpay_pdf:page:{page_no}:line:{line_no}"

                date_match = _DATE_PREFIX_RE.match(line)
                if date_match and parse_date(date_match.group("date")) is not None:
                    rest = date_match.group("rest").strip()
                    # A period summary line (e.g. "01 November 2026 - 30 ...")
                    # is not a transaction block start.
                    if not rest or rest.lower().startswith(_DETAIL_PREFIXES):
                        _finalize_block(current, rows)
                        current = _new_block(date_match.group("date"), rest, source_ref)
                        continue

                if current is None:
                    continue

                status_match = _STATUS_RE.match(line.strip())
                if status_match:
                    current["status"] = status_match.group("status").upper()
                    continue

                time_ref = _TIME_REF_RE.match(line)
                if time_ref:
                    current["time"] = _normalize_time(time_ref.group("time"))
                    ref_value = time_ref.group("ref").strip()
                    current["upi_ref"] = ref_value
                    continue

                time_only = _TIME_ONLY_RE.match(line)
                if time_only and not current["time"]:
                    current["time"] = _normalize_time(time_only.group("time"))
                    continue

                ref_only = _REF_ONLY_RE.match(line)
                if ref_only and not current["upi_ref"]:
                    current["upi_ref"] = ref_only.group("ref").strip()
                    continue

                if _is_bank_line(line):
                    hint, remark = _split_remark(line)
                    current["bank_hint"] = hint
                    if remark:
                        current["remark"] = remark
                    continue

                stripped = line.strip()
                if stripped.startswith("|"):
                    stripped = stripped[1:].strip()
                    if stripped:
                        existing = str(current.get("remark", ""))
                        current["remark"] = f"{existing}\n{stripped}".strip()
                    continue
                if stripped.lower().startswith("paid for"):
                    current["remark"] = stripped
                    continue
                if stripped.lower().startswith(_DETAIL_PREFIXES) and not current["detail"]:
                    current["detail"] = stripped
                    continue

                # Continuation lines: wrapped remark or wrapped transaction detail.
                existing_remark = str(current.get("remark", ""))
                existing_detail = str(current.get("detail", ""))
                if existing_remark:
                    current["remark"] = f"{existing_remark}\n{stripped}"
                elif existing_detail and not current["time"] and not current["upi_ref"]:
                    current["detail"] = f"{existing_detail} {stripped}".strip()

    _finalize_block(current, rows)

    if not saw_text or not saw_gpay_marker:
        raise FileProcessingError(
            NOT_A_STATEMENT,
            "this PDF doesn't look like a Google Pay UPI statement",
        )
    if not rows:
        raise FileProcessingError(
            NO_TRANSACTIONS_FOUND,
            "no transactions were found in this GPay PDF",
        )

    parsed_dates: list[date] = []
    for row in rows:
        parsed = parse_date(row["date"])
        if parsed is not None:
            parsed_dates.append(parsed)
    if period_start is None and parsed_dates:
        period_start = min(parsed_dates)
    if period_end is None and parsed_dates:
        period_end = max(parsed_dates)
    meta = {
        "period_start": period_start.isoformat() if period_start else None,
        "period_end": period_end.isoformat() if period_end else None,
        "account_masked": None,
    }
    return rows, meta
