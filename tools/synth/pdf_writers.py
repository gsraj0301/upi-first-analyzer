"""Deterministic synthetic PDF writers for HDFC bank and GPay UPI fixtures."""

from __future__ import annotations

import os
from datetime import date

from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from tools.synth.scenarios import (
    OPENING_BALANCE_PAISE,
    SCENARIOS,
    BankRow,
    UpiRow,
)

SYNTH_PDF_PASSWORD = "synthetic-pass"

_FONT_PATHS = ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",)
_FONT_NAME = "SynthDejaVuSans"
_font_registered = False


def _ensure_font() -> str:
    global _font_registered
    if _font_registered:
        return _FONT_NAME
    for path in _FONT_PATHS:
        if os.path.isfile(path):
            pdfmetrics.registerFont(TTFont(_FONT_NAME, path))
            _font_registered = True
            return _FONT_NAME
    raise RuntimeError(
        "synthetic PDF generation requires a Unicode font (DejaVuSans.ttf) for the rupee sign"
    )


def _make_canvas(
    path: str,
    pagesize: tuple[float, float],
    *,
    encryption_password: str | None = None,
) -> canvas.Canvas:
    encrypt = None
    if encryption_password is not None:
        encrypt = StandardEncryption(
            encryption_password,
            canPrint=1,
            canModify=0,
            canCopy=0,
            canAnnotate=0,
            strength=128,
        )
    return canvas.Canvas(
        path,
        pagesize=pagesize,
        pageCompression=1,
        invariant=1,
        encrypt=encrypt,
    )


def _to_paise(cell: str | None) -> int:
    if not cell:
        return 0
    text = (
        str(cell)
        .strip()
        .replace(",", "")
        .replace("₹", "")
        .replace("Rs", "")
        .replace("INR", "")
        .replace(" ", "")
    )
    if text in ("", "-", "0", "0.0", "0.00"):
        return 0
    neg = text.startswith(("(", "-"))
    text = text.lstrip("()-−")
    if not text:
        return 0
    if "." in text:
        units, frac = text.split(".", 1)
        frac = (frac + "00")[:2]
    else:
        units, frac = text, "00"
    value = int(units) * 100 + int(frac)
    return -value if neg else value


def _money(paise: int) -> str:
    return f"{paise // 100}.{paise % 100:02d}"


def _compute_balances(bank_rows: list[BankRow], opening_paise: int) -> list[str]:
    balance = opening_paise
    out: list[str] = []
    for row in bank_rows:
        balance = (
            balance
            - _to_paise(row.withdrawal)
            + _to_paise(row.deposit)
        )
        out.append(_money(balance))
    return out


def _wrap_at_spaces(text: str, max_chars: int | None) -> list[str]:
    if not max_chars or len(text) <= max_chars:
        return [text]
    lines: list[str] = []
    remaining = text
    while len(remaining) > max_chars:
        cut = remaining.rfind(" ", 0, max_chars + 1)
        if cut <= 0:
            # Do not split inside a token: the parser only rejoins on word boundaries.
            lines.append(remaining)
            return lines
        lines.append(remaining[:cut].strip())
        remaining = remaining[cut + 1 :].strip()
    if remaining:
        lines.append(remaining)
    return lines or [""]


def _draw_hdfc_page(
    canv: canvas.Canvas,
    *,
    page_no: int,
    page_count: int,
    spec_rows: list[BankRow],
    spec_balances: list[str],
    include_preamble: bool,
    narration_wrap_chars: int | None,
    font: str,
) -> None:
    _width, height = 842.0, 595.0
    canv.setFont(font, 7)
    y = height - 34
    if include_preamble:
        canv.drawString(24, y, "HDFC Bank")
        y -= 12
        canv.drawString(24, y, "Account Statement")
        y -= 12
        canv.drawString(24, y, "Statement From 01/11/2026 To 30/11/2026")
        y -= 12
        canv.drawString(24, y, "Account No: XXXXXX7679")
        y -= 12
        canv.drawString(24, y, f"Opening Balance: {_money(OPENING_BALANCE_PAISE)}")
        y -= 18

    headers = [
        (24, "Date"),
        (88, "Narration"),
        (466, "Chq./Ref.No."),
        (568, "Value Dt"),
        (628, "Withdrawal Amt."),
        (704, "Deposit Amt."),
        (774, "Closing Balance"),
    ]
    for x, label in headers:
        canv.drawString(x, y, label)
    y -= 12
    canv.drawString(24, y, "*")
    canv.drawString(88, y, "*")
    canv.drawString(466, y, "*")
    canv.drawString(568, y, "*")
    canv.drawString(628, y, "*")
    canv.drawString(704, y, "*")
    canv.drawString(774, y, "*")
    y -= 12

    for row, balance in zip(spec_rows, spec_balances, strict=True):
        date_text = row.date.strftime("%d/%m/%Y")
        narration_lines = _wrap_at_spaces(row.narration, narration_wrap_chars)
        line_y = y
        canv.drawString(24, line_y, date_text)
        canv.drawString(88, line_y, narration_lines[0])
        canv.drawString(466, line_y, row.ref or "-")
        canv.drawString(568, line_y, date_text)
        if row.withdrawal:
            canv.drawRightString(696, line_y, row.withdrawal)
        if row.deposit:
            canv.drawRightString(764, line_y, row.deposit)
        canv.drawRightString(832, line_y, balance)
        line_y -= 11
        for extra in narration_lines[1:]:
            canv.drawString(88, line_y, extra)
            line_y -= 11
        y = line_y - 4

    if page_no == page_count:
        y -= 2
        canv.drawString(24, y, "--- End Of Statement ---")
        y -= 11
        canv.drawString(
            24,
            y,
            "This is a computer generated statement and does not require signature",
        )
    canv.drawString(760, 18, f"Page {page_no} of {page_count}")
    canv.showPage()


def write_hdfc_pdf(
    path: str,
    bank_rows: list[BankRow],
    balances: list[str] | None = None,
    *,
    encryption_password: str | None = None,
    narration_wrap_chars: int | None = None,
    rows_per_page: int = 3,
) -> None:
    """Write a deterministic HDFC-shaped multi-page statement PDF."""
    font = _ensure_font()
    if balances is None:
        balances = _compute_balances(bank_rows, OPENING_BALANCE_PAISE)
    if len(balances) != len(bank_rows):
        raise ValueError("balances length must match bank rows")
    chunks = [
        list(range(i, min(i + rows_per_page, len(bank_rows))))
        for i in range(0, len(bank_rows), rows_per_page)
    ] or [[]]
    canv = _make_canvas(
        path,
        (842.0, 595.0),
        encryption_password=encryption_password,
    )
    page_count = len(chunks)
    for page_no, indexes in enumerate(chunks, start=1):
        page_rows = [bank_rows[i] for i in indexes]
        page_balances = [balances[i] for i in indexes]
        _draw_hdfc_page(
            canv,
            page_no=page_no,
            page_count=page_count,
            spec_rows=page_rows,
            spec_balances=page_balances,
            include_preamble=page_no == 1,
            narration_wrap_chars=narration_wrap_chars,
            font=font,
        )
    canv.save()


def _format_gpay_date(value: date) -> str:
    return value.strftime("%d %b, %Y")


def _format_gpay_time(value: str) -> str:
    try:
        hour_text, minute_text = value.strip().split(":", 1)
        hour = int(hour_text)
        minute = int(minute_text)
    except ValueError:
        return value
    suffix = "AM" if hour < 12 else "PM"
    display_hour = hour % 12 or 12
    return f"{display_hour}:{minute:02d} {suffix}"


def _draw_gpay_page_header(
    canv: canvas.Canvas,
    *,
    page_no: int,
    page_count: int,
    include_period: bool,
    font: str,
) -> float:
    _width, height = 595.0, 842.0
    y = height - 42
    canv.setFont(font, 11)
    canv.drawString(40, y, "Transaction statement")
    y -= 13
    canv.setFont(font, 8)
    canv.drawString(40, y, "9000000000, support@example.com")
    if include_period:
        y -= 13
        canv.drawString(40, y, "Transaction statement period")
        y -= 11
        canv.drawString(40, y, "01 Nov, 2026 - 30 Nov, 2026")
        y -= 11
        canv.drawString(40, y, "Transaction details")
        y -= 12
        canv.drawString(40, y, "Date & time")
        canv.drawString(170, y, "Transaction details")
        canv.drawString(490, y, "Amount")
    y -= 16
    canv.setFont(font, 8)
    canv.drawString(40, 46, f"Page {page_no} of {page_count}")
    canv.drawString(40, 34, "Note: This is a synthetic statement for testing.")
    canv.drawString(40, 24, "received. Any payments transactions and activity deleted.")
    return y


def _draw_gpay_block(canv: canvas.Canvas, y: float, row: UpiRow, font: str) -> float:
    canv.setFont(font, 8.5)
    canv.drawString(40, y, f"{_format_gpay_date(row.date)} {row.detail}")
    y -= 12
    canv.setFont(font, 8)
    time_text = _format_gpay_time(row.time)
    if row.upi_ref:
        canv.drawString(40, y, f"{time_text} {row.upi_ref}")
    else:
        canv.drawString(40, y, time_text)
    y -= 12
    if row.status and row.status != "SUCCESS":
        canv.drawString(40, y, f"Status: {row.status}")
        y -= 12
    hint = row.bank_hint or ""
    remark = row.remark or ""
    if remark:
        remark_lines = remark.splitlines() or [remark]
        canv.drawString(40, y, f"{hint} | {remark_lines[0]}")
        y -= 11
        for extra in remark_lines[1:]:
            canv.drawString(55, y, extra)
            y -= 11
    else:
        canv.drawString(40, y, hint)
        y -= 11
    return y - 10


def write_gpay_pdf(
    path: str,
    upi_rows: list[UpiRow],
    *,
    encryption_password: str | None = None,
    rows_per_page: int = 2,
) -> None:
    """Write a deterministic GPay-shaped multi-page statement PDF."""
    font = _ensure_font()
    chunks = [
        list(range(i, min(i + rows_per_page, len(upi_rows))))
        for i in range(0, len(upi_rows), rows_per_page)
    ] or [[]]
    canv = _make_canvas(
        path,
        (595.0, 842.0),
        encryption_password=encryption_password,
    )
    page_count = len(chunks)
    for page_no, indexes in enumerate(chunks, start=1):
        y = _draw_gpay_page_header(
            canv,
            page_no=page_no,
            page_count=page_count,
            include_period=page_no == 1,
            font=font,
        )
        for idx in indexes:
            y = _draw_gpay_block(canv, y, upi_rows[idx], font)
        canv.showPage()
    canv.save()


def write_pdf_fixtures(out_dir: str) -> None:
    """Write bank.pdf and upi.pdf for every synthetic scenario."""
    os.makedirs(out_dir, exist_ok=True)
    for scenario_id, builder in sorted(SCENARIOS.items()):
        spec = builder()
        target_dir = os.path.join(out_dir, scenario_id)
        os.makedirs(target_dir, exist_ok=True)
        balances = _compute_balances(spec.bank_rows, OPENING_BALANCE_PAISE)
        if scenario_id == "broken_balance_row":
            balances[1] = _money(_to_paise(balances[1]) + 10000)
        write_hdfc_pdf(
            os.path.join(target_dir, "bank.pdf"),
            spec.bank_rows,
            balances,
            narration_wrap_chars=12 if scenario_id == "wrapped_pdf_narration" else None,
        )
        upi_password = (
            SYNTH_PDF_PASSWORD
            if spec.expected_error
            and spec.expected_error.get("stage") == "upi_extract"
            else None
        )
        write_gpay_pdf(
            os.path.join(target_dir, "upi.pdf"),
            spec.upi_rows,
            encryption_password=upi_password,
        )
