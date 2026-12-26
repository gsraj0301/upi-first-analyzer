"""Writers for synthetic fixtures: .xls (xlwt), .xlsx (openpyxl), CSV, JSON."""

from __future__ import annotations

import csv
import io
import json
import os
import re
import zipfile
from datetime import date, datetime

import xlwt
from openpyxl import Workbook

_FIXED_ZIP_TIME = (2026, 1, 1, 0, 0, 0)
_FIXED_ISO_TIME = "2026-01-01T00:00:00Z"
_MODIFIED_RE = re.compile(r"(<dcterms:modified[^>]*>)[^<]*(</dcterms:modified>)")


def normalize_xlsx(path: str) -> None:
    """Rewrite an xlsx zip archive with fixed timestamps for byte determinism."""
    with zipfile.ZipFile(path, "r") as src:
        entries = [(info.filename, src.read(info.filename)) for info in src.infolist()]
    tmp = f"{path}.tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as dst:
        for name, data in entries:
            if name == "docProps/core.xml":
                text = data.decode("utf-8")
                text = _MODIFIED_RE.sub(
                    lambda m: f"{m.group(1)}{_FIXED_ISO_TIME}{m.group(2)}", text
                )
                data = text.encode("utf-8")
            info = zipfile.ZipInfo(name, date_time=_FIXED_ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            dst.writestr(info, data)
    os.replace(tmp, path)


def _style_header():
    style = xlwt.XFStyle()
    font = xlwt.Font()
    font.bold = True
    style.font = font
    return style


def write_xls(path: str, rows: list[list]) -> None:
    book = xlwt.Workbook()
    sheet = book.add_sheet("Sheet1")
    default_style = xlwt.XFStyle()
    header_style = _style_header()
    for r, row_vals in enumerate(rows):
        for c, v in enumerate(row_vals):
            style = header_style if r == 0 else default_style
            if isinstance(v, datetime):
                sheet.write(r, c, v, style)
            else:
                sheet.write(r, c, v, style)
    book.save(path)


def write_xlsx(path: str, rows: list[list]) -> None:
    book = Workbook()
    sheet = book.active
    sheet.title = "Sheet1"
    created = datetime(2026, 1, 1)
    book.properties.created = created
    book.properties.modified = created
    for r, row_vals in enumerate(rows, start=1):
        for c, v in enumerate(row_vals, start=1):
            sheet.cell(row=r, column=c, value=v)
    book.save(path)
    normalize_xlsx(path)


def write_csv(path: str, rows: list[list]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        for row_vals in rows:
            writer.writerow(row_vals)


def write_json(path: str, obj) -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, indent=2, sort_keys=True)
        fh.write("\n")


def answer_key_obj(
    scenario_id: str,
    seed: int,
    bank_row_count: int,
    upi_row_count: int,
    bank_checks: list[dict],
    upi_checks: list[dict],
    groups: list[dict],
    open_items: list[dict],
    fees: list[dict],
    categories: dict[str, str],
    skip_rows: list[dict] | None = None,
    expected_error: dict | None = None,
    ruleset_version: str = "1.0",
) -> dict:
    return {
        "scenario": scenario_id,
        "seed": seed,
        "ruleset_version": ruleset_version,
        "bank": {
            "parser_id": "hdfc_excel",
            "parser_version": "1.0",
            "row_count": bank_row_count,
            "checks": bank_checks,
        },
        "upi": {
            "parser_id": "gpay_structured",
            "parser_version": "1.0",
            "row_count": upi_row_count,
            "checks": upi_checks,
        },
        "skip_rows": skip_rows or [],
        "groups": groups,
        "open_items": open_items,
        "fees": fees,
        "categories": categories,
        "expected_error": expected_error,
    }
