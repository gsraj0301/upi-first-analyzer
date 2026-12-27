"""HDFC PDF statement adapter using word coordinates and semantic headers."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

from app.processing.errors import (
    HEADER_NOT_FOUND,
    NO_TRANSACTIONS_FOUND,
    PARSE_FAILED,
    TOO_MANY_ROWS,
    FileProcessingError,
)
from app.processing.limits import MAX_PDF_PAGES, MAX_ROWS
from app.processing.mapping.hdfc import (
    CANONICAL_SLOTS,
    _header_score,
    _is_mask_row,
    _map_header,
    _parse_balance,
    _parse_last4,
    _parse_period,
)
from app.processing.normalizers.dates import parse_date
from app.processing.pdf.reader import open_statement_pdf
from app.schemas.table import StatementMeta


@dataclass
class _Word:
    text: str
    x0: float
    x1: float
    top: float
    bottom: float


@dataclass
class _Line:
    top: float
    words: list[_Word] = field(default_factory=list)

    @property
    def text(self) -> str:
        return " ".join(w.text for w in self.words)


def _extract_words(page) -> list[_Word]:
    try:
        raw = page.extract_words(
            keep_blank_chars=False,
            use_text_flow=False,
            x_tolerance=1.5,
            y_tolerance=2,
        )
    except Exception as exc:
        raise FileProcessingError(PARSE_FAILED, "could not extract words from PDF page") from exc
    words: list[_Word] = []
    for item in raw:
        text = str(item.get("text", "")).strip()
        if not text:
            continue
        words.append(
            _Word(
                text=text,
                x0=float(item.get("x0", 0)),
                x1=float(item.get("x1", 0)),
                top=float(item.get("top", 0)),
                bottom=float(item.get("bottom", 0)),
            )
        )
    return words


def _group_lines(words: list[_Word], tolerance: float = 2.5) -> list[_Line]:
    lines: list[_Line] = []
    for word in sorted(words, key=lambda w: (round(w.top, 1), w.x0)):
        if lines and abs(word.top - lines[-1].top) <= tolerance:
            lines[-1].words.append(word)
        else:
            lines.append(_Line(top=word.top, words=[word]))
    for line in lines:
        line.words.sort(key=lambda w: w.x0)
    return lines


def _header_cells(line: _Line, gap: float = 7.0) -> list[tuple[str, float]]:
    """Group words on a header line into labels with their starting x0."""
    cells: list[tuple[str, float]] = []
    current_words: list[str] = []
    start_x: float | None = None
    prev_x1: float | None = None
    for word in sorted(line.words, key=lambda w: w.x0):
        if start_x is None:
            start_x = word.x0
            current_words = [word.text]
        elif prev_x1 is not None and word.x0 - prev_x1 > gap:
            cells.append((" ".join(current_words), start_x))
            start_x = word.x0
            current_words = [word.text]
        else:
            current_words.append(word.text)
        prev_x1 = word.x1
    if start_x is not None and current_words:
        cells.append((" ".join(current_words), start_x))
    return cells


def _detect_header(line: _Line) -> tuple[dict[str, float], list[str]] | None:
    cells = _header_cells(line)
    if len(cells) < 3:
        return None
    labels = [label for label, _ in cells]
    cell_map = _map_header(labels)
    if not _header_score(cell_map):
        return None
    anchors = {slot: cells[col][1] for slot, col in cell_map.items() if col < len(cells)}
    return anchors, labels


def _line_looks_like_footer(text: str) -> bool:
    low = text.strip().lower()
    if not low:
        return True
    return low.startswith(
        (
            "this is a computer generated",
            "registered office",
            "gstn",
            "---",
            "page ",
            "statement from ",
            "end of statement",
        )
    )


def _assign_words_to_slots(
    line: _Line, anchors: dict[str, float], tol: float = 3.0
) -> dict[str, str]:
    ordered = sorted(
        ((anchors[slot], slot) for slot in CANONICAL_SLOTS if slot in anchors),
        key=lambda item: item[0],
    )
    if not ordered:
        return {}
    values: dict[str, list[str]] = {}
    first_x = ordered[0][0] - tol
    for word in sorted(line.words, key=lambda w: w.x0):
        if word.x0 < first_x:
            continue
        chosen_slot = ordered[0][1]
        for anchor_x, slot in ordered:
            if word.x0 + tol >= anchor_x:
                chosen_slot = slot
            else:
                break
        values.setdefault(chosen_slot, []).append(word.text)
    return {slot: " ".join(parts).strip() for slot, parts in values.items()}


def _is_date_cell(cell: str) -> bool:
    if not cell.strip():
        return False
    return parse_date(cell) is not None or bool(
        re.match(r"^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$", cell.strip())
    )


def _parse_hdfc_pdf_pages(
    data: bytes, *, password: str | None, max_pages: int
) -> tuple[list[dict[str, str]], StatementMeta, list[str]]:
    preamble_parts: list[str] = []
    anchors: dict[str, float] | None = None
    raw_headers: list[str] = []
    header_found = False
    end_of_statement = False
    rows: list[dict[str, str]] = []
    current: dict[str, str] | None = None
    current_source_ref = ""

    def finalize_current() -> None:
        nonlocal current
        if current is None:
            return
        slot_values = {
            slot: str(current.get(slot, "")).strip()
            for slot in CANONICAL_SLOTS
            if slot in current
        }
        if not any(slot_values.values()):
            current = None
            return
        padded = [slot_values.get(slot, "") for slot in CANONICAL_SLOTS]
        if _is_mask_row(padded):
            current = None
            return
        joined = " | ".join(slot_values.values()).upper()
        if "END OF STATEMENT" in joined:
            current = None
            return
        rows.append(
            {
                **slot_values,
                "__source_ref__": current.get("__source_ref__", current_source_ref),
            }
        )
        if len(rows) > MAX_ROWS:
            raise FileProcessingError(
                TOO_MANY_ROWS,
                f"statement has more than {MAX_ROWS} data rows",
            )
        current = None

    with open_statement_pdf(data, password=password, max_pages=max_pages) as pdf:
        for page_no, page in enumerate(pdf.pages, start=1):
            lines = _group_lines(_extract_words(page))
            for line_no, line in enumerate(lines, start=1):
                text = line.text.strip()
                if not text:
                    continue
                upper = text.upper()
                if "END OF STATEMENT" in upper or "STATEMENT SUMMARY" in upper:
                    finalize_current()
                    end_of_statement = True
                    break

                detected = _detect_header(line)
                if detected is not None:
                    if not header_found:
                        raw_headers = detected[1]
                    anchors, _ = detected
                    header_found = True
                    continue

                if not header_found:
                    preamble_parts.append(text)
                    continue

                if _line_looks_like_footer(text):
                    continue
                if anchors is None:
                    continue

                slots = _assign_words_to_slots(line, anchors)
                nonempty = {k: v for k, v in slots.items() if v.strip()}
                if not nonempty:
                    continue
                if _is_mask_row([nonempty.get(slot, "") for slot in CANONICAL_SLOTS]):
                    continue

                date_value = nonempty.get("date", "").strip()
                source_ref = f"hdfc_pdf:page:{page_no}:line:{line_no}"
                if _is_date_cell(date_value):
                    finalize_current()
                    current = {
                        **{slot: "" for slot in CANONICAL_SLOTS},
                        "date": date_value,
                        "__source_ref__": source_ref,
                    }
                    current_source_ref = source_ref
                    for slot, value in nonempty.items():
                        if slot == "date":
                            continue
                        current[slot] = value
                    continue

                if current is None:
                    continue

                # Continuation lines: wrapped narration (and rarely wrapped ref).
                if nonempty.get("narration"):
                    existing = current.get("narration", "").strip()
                    addition = nonempty["narration"].strip()
                    current["narration"] = (
                        f"{existing} {addition}".strip() if existing else addition
                    )
                if nonempty.get("ref"):
                    existing_ref = current.get("ref", "").strip()
                    addition_ref = nonempty["ref"].strip()
                    if addition_ref not in existing_ref:
                        current["ref"] = (
                            f"{existing_ref} {addition_ref}".strip()
                            if existing_ref
                            else addition_ref
                        )
                # Other columns on a continuation line mean a footer/header slipped in;
                # ignore them rather than corrupting the active row.
            if end_of_statement:
                break

    finalize_current()

    if not header_found:
        raise FileProcessingError(
            HEADER_NOT_FOUND,
            "could not detect HDFC statement header row (expected Date, Narration, "
            "withdrawal/deposit or Amount)",
        )
    if not rows:
        raise FileProcessingError(
            NO_TRANSACTIONS_FOUND,
            "header detected but no transaction rows were found",
        )

    preamble_text = " ".join(preamble_parts)
    period = _parse_period(preamble_text)
    account_masked = _parse_last4(preamble_text)
    opening = _parse_balance(preamble_text, "opening")
    closing = _parse_balance(preamble_text, "closing")
    metadata = StatementMeta(
        period_start=date(*period[0]) if period else None,
        period_end=date(*period[1]) if period else None,
        account_masked=account_masked,
        opening_balance_paise=opening,
        closing_balance_paise=closing,
    )
    return rows, metadata, raw_headers


def parse_hdfc_pdf(
    data: bytes,
    *,
    password: str | None = None,
    max_pages: int = MAX_PDF_PAGES,
) -> tuple[list[dict[str, str]], StatementMeta, list[str]]:
    """Parse an HDFC PDF statement into mapped row cells + metadata."""
    return _parse_hdfc_pdf_pages(data, password=password, max_pages=max_pages)
