"""N01 date parsing (pure, deterministic, no wall-clock)."""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta

_MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    "january": 1, "february": 2, "march": 3, "april": 4, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10,
    "november": 11, "december": 12,
}

_SERIAL_EPOCH = date(1899, 12, 30)
_SERIAL_MAX = 2958465  # 9999-12-31 in Excel 1900 system


def parse_date(raw) -> date | None:
    """Parse accepted statement date formats; day-first for Indian statements.

    Accepts date/datetime objects, Excel serial integers, and strings:
    DD/MM/YY, DD/MM/YYYY, DD-MM-YYYY, DD Mon YYYY, DD Mon, YYYY,
    DD Mon, YY, ISO YYYY-MM-DD.
    """
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        if 1 <= raw <= _SERIAL_MAX:
            return _SERIAL_EPOCH + timedelta(days=raw)
        return None
    if isinstance(raw, float):
        if raw == int(raw) and 1 <= raw <= _SERIAL_MAX:
            return _SERIAL_EPOCH + timedelta(days=int(raw))
        return None

    text = raw.strip()
    if re.fullmatch(r"\d{4,8}", text):
        serial = int(text)
        if 1 <= serial <= _SERIAL_MAX:
            return _SERIAL_EPOCH + timedelta(days=serial)
        return None
    # ISO first
    m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", text)
    if m:
        return _build_date(int(m.group(1)), int(m.group(2)), int(m.group(3)))

    for pattern in (
        r"(\d{1,2})/(\d{1,2})/(\d{4})",   # DD/MM/YYYY
        r"(\d{1,2})/(\d{1,2})/(\d{2})",   # DD/MM/YY
        r"(\d{1,2})-(\d{1,2})-(\d{4})",   # DD-MM-YYYY
    ):
        m = re.fullmatch(pattern, text)
        if m:
            year = int(m.group(3))
            if len(m.group(3)) == 2:
                year = 2000 + year if year <= 68 else 1900 + year
            return _build_date(year, int(m.group(2)), int(m.group(1)))

    m = re.fullmatch(r"(\d{1,2})\s+([A-Za-z]+)\s*,?\s*(\d{4})", text)
    if m:
        return _build_date(int(m.group(3)), _MONTHS.get(m.group(2).lower()), int(m.group(1)))

    m = re.fullmatch(r"(\d{1,2})\s+([A-Za-z]+)\s*,?\s*(\d{2})", text)
    if m:
        year = int(m.group(3))
        year = 2000 + year if year <= 68 else 1900 + year
        return _build_date(year, _MONTHS.get(m.group(2).lower()), int(m.group(1)))

    return None


def _build_date(year: int, month: int | None, day: int) -> date | None:
    if month is None or not (1 <= month <= 12):
        return None
    try:
        return date(year, month, day)
    except ValueError:
        return None
