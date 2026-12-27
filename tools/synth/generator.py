"""Generator orchestration: scenarios + layout-variation fixtures."""

from __future__ import annotations

import os
from datetime import date, datetime, timedelta

from openpyxl import Workbook


from tools.synth.pdf_writers import (
    SYNTH_PDF_PASSWORD,
    write_gpay_pdf,
    write_hdfc_pdf,
)
from tools.synth.scenarios import (
    OPENING_BALANCE_PAISE,
    SCENARIOS,
    BankRow,
    ScenarioSpec,
    base_dataset,
)
from tools.synth.writers import (
    answer_key_obj,
    normalize_xlsx,
    write_csv,
    write_json,
    write_xls,
    write_xlsx,
)

HEADER = ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"]

DATE_FMT = "%d/%m/%Y"


def _preamble_lines(period_start, period_end, account_last4, opening_balance_paise):
    return [
        [f"Statement From {period_start.strftime(DATE_FMT)} To {period_end.strftime(DATE_FMT)}"],
        [f"Account No: XXXXXX{account_last4}"],
        [f"Opening Balance: {money(opening_balance_paise)}"],
        [],
    ]


def money(paise: int) -> str:
    return f"{paise // 100}.{paise % 100:02d}"


def indian_group(rupees: int) -> str:
    s = str(abs(rupees))
    if len(s) <= 3:
        return s
    groups = [s[-3:]]
    head = s[:-3]
    while len(head) > 2:
        groups.append(head[-2:])
        head = head[:-2]
    if head:
        groups.append(head)
    return ",".join(reversed(groups))


def to_paise(cell: str | None) -> int:
    if cell is None:
        return 0
    text = cell.strip().replace(",", "").replace("₹", "").replace("Rs", "").replace("INR", "").replace(" ", "")
    if text in ("", "-", "0", "0.0", "0.00"):
        return 0
    neg = text.startswith("(") or text.startswith("-")
    text = text.lstrip("()-−")
    if not text:
        return 0
    if "." in text:
        units, frac = text.split(".", 1)
        frac = (frac + "00")[:2]
    else:
        units, frac = text, "00"
    try:
        value = int(units) * 100 + int(frac)
    except ValueError:
        return 0
    return -value if neg else value


def _iso(d: date) -> str:
    return d.strftime(DATE_FMT)


def _compute_balances(bank_rows, opening_paise):
    bal = opening_paise
    out = []
    for row in bank_rows:
        w = to_paise(row.withdrawal) if row.withdrawal else 0
        dep = to_paise(row.deposit) if row.deposit else 0
        bal = bal - w + dep
        out.append(money(bal))
    return out


def _bank_table_rows(bank_rows, balances, header_row_offset: int = 5):
    """Build raw sheet rows: preamble + header + mask + data + footer."""
    rows = []
    rows.extend(_preamble_lines(date(2026, 11, 1), date(2026, 11, 30), "7679", OPENING_BALANCE_PAISE))
    rows.append([])
    rows.append(HEADER)
    rows.append(["*"] * len(HEADER))
    for i, row in enumerate(bank_rows):
        rows.append([
            _iso(row.date),
            row.narration,
            row.ref or "-",
            _iso(row.date),
            row.withdrawal or "",
            row.deposit or "",
            balances[i],
        ])
    rows.append(["--- End Of Statement ---"])
    rows.append(["This is a computer generated statement and does not require signature"])
    return rows


def _upi_json_obj(upi_rows):
    return {
        "meta": {
            "kind": "upi_report",
            "provider": "gpay",
            "period_start": "2026-11-01",
            "period_end": "2026-11-30",
            "account_masked": None,
        },
        "rows": [
            {
                "date": _iso(r.date),
                "time": r.time,
                "detail": r.detail,
                "upi_ref": r.upi_ref or "",
                "bank_hint": r.bank_hint or "",
                "remark": r.remark or "",
                "status": r.status,
            }
            for r in upi_rows
        ],
    }


def _upi_csv_rows(upi_rows):
    rows = [["date", "time", "detail", "upi_ref", "bank_hint", "remark", "status"]]
    for r in upi_rows:
        rows.append([_iso(r.date), r.time, r.detail, r.upi_ref or "", r.bank_hint or "", r.remark or "", r.status])
    return rows


def generate_scenario(scenario_id: str, seed: int, out_dir: str) -> dict:
    builder = SCENARIOS[scenario_id]
    spec: ScenarioSpec = builder()
    target_dir = os.path.join(out_dir, scenario_id)
    os.makedirs(target_dir, exist_ok=True)

    balances = _compute_balances(spec.bank_rows, OPENING_BALANCE_PAISE)
    if scenario_id == "broken_balance_row":
        # corrupt row 2 closing balance by +₹100.00 (last row, no cascade)
        corrupt_paise = to_paise(balances[1]) + 10000
        balances[1] = money(corrupt_paise)
    # password_pdf scenario: UPI rows intentionally empty; generator keeps rows empty.
    bank_rows_raw = _bank_table_rows(spec.bank_rows, balances)

    write_xls(os.path.join(target_dir, "bank.xls"), bank_rows_raw)
    write_xlsx(os.path.join(target_dir, "bank.xlsx"), bank_rows_raw)
    write_csv(os.path.join(target_dir, "bank.csv"), bank_rows_raw)

    if spec.expected_error and spec.expected_error.get("stage") == "upi_extract":
        upi_json = {"meta": {"encrypted": True, "requires_password": True}, "rows": []}
        upi_csv = [["date", "time", "detail", "upi_ref", "bank_hint", "remark", "status"]]
    else:
        upi_json = _upi_json_obj(spec.upi_rows)
        upi_csv = _upi_csv_rows(spec.upi_rows)

    write_json(os.path.join(target_dir, "upi.json"), upi_json)
    write_csv(os.path.join(target_dir, "upi.csv"), upi_csv)

    write_hdfc_pdf(
        os.path.join(target_dir, "bank.pdf"),
        spec.bank_rows,
        balances,
        narration_wrap_chars=12 if scenario_id == "wrapped_pdf_narration" else None,
    )
    upi_password = (
        SYNTH_PDF_PASSWORD
        if spec.expected_error and spec.expected_error.get("stage") == "upi_extract"
        else None
    )
    write_gpay_pdf(
        os.path.join(target_dir, "upi.pdf"),
        spec.upi_rows,
        encryption_password=upi_password,
    )

    answer = answer_key_obj(
        scenario_id=scenario_id,
        seed=seed,
        bank_row_count=len(spec.bank_rows),
        upi_row_count=len(spec.upi_rows),
        bank_checks=spec.checks.get("bank", []),
        upi_checks=spec.checks.get("upi", []),
        groups=spec.groups,
        open_items=spec.open_items,
        fees=spec.fees,
        categories=spec.categories,
        skip_rows=spec.skip_rows,
        expected_error=spec.expected_error,
    )
    write_json(os.path.join(target_dir, "answer_key.json"), answer)
    return answer


# ---------------------------------------------------------------- layouts


def _expect(rows, checks=None, categories=None, metadata=None):
    return {
        "metadata": metadata or {},
        "rows": rows,
        "checks": checks or [],
        "categories": categories or {},
    }


LAYOUT_VARIANTS = [
    "standard",
    "renamed_columns",
    "reordered_columns",
    "single_amount_drcr",
    "single_amount_signed",
    "extra_preamble_footer",
    "indian_comma_amounts",
    "date_formats",
    "multi_sheet",
    "slash_narration",
    "masked_refs",
    "no_opening_balance",
]


def _base_bank_rows():
    bank, _upi, _cats = base_dataset()
    return bank


def layout_standard():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    rows = _bank_table_rows(bank, balances)
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "ref_quality": "full",
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679", "period": "2026-11-01 to 2026-11-30"})


def layout_renamed_columns():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    header = ["Txn Date", "Particulars", "Chq/Ref No", "Value Date", "Withdrawal", "Deposit", "Balance"]
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        header,
        ["*"] * len(header),
    ]
    for i, r in enumerate(bank):
        rows.append([
            _iso(r.date), r.narration, r.ref or "-", _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    rows.append(["--- End Of Statement ---"])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_reordered_columns():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    header = ["Closing Balance", "Deposit Amt.", "Withdrawal Amt.", "Value Dt", "Narration", "Ref No.", "Date"]
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        header,
        ["*"] * len(header),
    ]
    for i, r in enumerate(bank):
        rows.append([
            balances[i], r.deposit or "", r.withdrawal or "", _iso(r.date),
            r.narration, r.ref or "-", _iso(r.date),
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_single_amount_drcr():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    header = ["Date", "Narration", "Ref No.", "Amount", "Dr/Cr", "Balance"]
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        header,
        ["*"] * len(header),
    ]
    for i, r in enumerate(bank):
        rows.append([
            _iso(r.date), r.narration, r.ref or "-",
            money(int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0))),
            "DR" if r.withdrawal else "CR",
            balances[i],
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_single_amount_signed():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    header = ["Date", "Particulars", "Ref", "Amount", "Balance"]
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        header,
        ["*"] * len(header),
    ]
    for i, r in enumerate(bank):
        amt = int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0))
        signed = f"-{money(amt)}" if r.withdrawal else money(amt)
        rows.append([_iso(r.date), r.narration, r.ref or "-", signed, balances[i]])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_extra_preamble_footer():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
    ]
    for i in range(20):
        rows.append([f"additional preamble line {i + 1}"])
    rows.append(HEADER)
    rows.append(["*"] * len(HEADER))
    for i, r in enumerate(bank):
        rows.append([
            _iso(r.date), r.narration, r.ref or "-", _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    rows.append(["--- End Of Statement ---"])
    rows.append(["Note: this is a system-generated statement."])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_indian_comma_amounts():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 12,50,000.00"],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    for i, r in enumerate(bank):
        amt = int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0))
        rows.append([
            _iso(r.date), r.narration, r.ref or "-", _iso(r.date),
            f"{indian_group(amt // 100)}.{amt % 100:02d}" if r.withdrawal else "",
            f"{indian_group(amt // 100)}.{amt % 100:02d}" if r.deposit else "",
            balances[i],
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_date_formats():
    base = _base_bank_rows()[0]
    bank = [base]
    for i in range(1, 6):
        ref = f"4123456789{i + 10:02d}"
        bank.append(
            BankRow(
                row=i + 1,
                date=date(2026, 11, 5) + timedelta(days=i),
                withdrawal=base.withdrawal,
                deposit=base.deposit,
                narration=base.narration.replace(base.ref, ref),
                ref=ref,
                category=base.category,
            )
        )
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    formats = ["%d/%m/%y", "%d-%m-%Y", "%d %b %Y", "%d %b, %Y", "%d %b, %y"]
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    # Excel 1900-system serial date for 2026-11-10 (last row, written as a number)
    serial = (date(2026, 11, 10) - date(1899, 12, 30)).days
    for i, r in enumerate(bank):
        date_cell = serial if i == len(bank) - 1 else r.date.strftime(formats[i])
        rows.append([
            date_cell, r.narration, r.ref or "-", _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_multi_sheet():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    # two sheets: first cover (no header), second data with header
    sheet1 = [
        ["Cover Sheet", ""],
        ["HDFC Bank", "Account Statement"],
        ["Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
    ]
    sheet2 = [
        ["Confidential", ""],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    for i, r in enumerate(bank):
        sheet2.append([
            _iso(r.date), r.narration, r.ref or "-", _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    sheets = {"Cover": sheet1, "Sheet1": sheet2}
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return sheets, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_slash_narration():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    slash_rows = []
    for r in bank:
        parts = r.narration.replace("-", "/")
        slash_rows.append([_iso(r.date), parts, r.ref or "-", _iso(r.date), r.withdrawal or "", r.deposit or "", balances[r.row - 1]])
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        ["Opening Balance: 1250000.00"],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    rows.extend(slash_rows)
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    return rows, _expect(expected_rows, metadata={"account_masked": "7679"})


def layout_masked_refs():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        [f"Opening Balance: {money(OPENING_BALANCE_PAISE)}"],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    for i, r in enumerate(bank):
        masked_ref = "****1234"
        masked_narration = r.narration.replace(r.ref or "", masked_ref)
        rows.append([
            _iso(r.date), masked_narration, masked_ref, _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": "****1234",
            "ref_quality": "masked",
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    checks = [
        {"row": i, "rule_id": "N06", "code": "ref_masked", "severity": "warn"}
        for i in range(len(bank))
    ]
    return rows, _expect(expected_rows, checks=checks, metadata={"account_masked": "7679"})


def layout_no_opening_balance():
    bank = _base_bank_rows()
    balances = _compute_balances(bank, OPENING_BALANCE_PAISE)
    rows = [
        [f"Statement From 01/11/2026 To 30/11/2026"],
        ["Account No: XXXXXX7679"],
        [],
        HEADER,
        ["*"] * len(HEADER),
    ]
    for i, r in enumerate(bank):
        rows.append([
            _iso(r.date), r.narration, r.ref or "-", _iso(r.date),
            r.withdrawal or "", r.deposit or "", balances[i],
        ])
    expected_rows = [
        {
            "row_index": i,
            "txn_date": r.date.isoformat(),
            "direction": "debit" if r.withdrawal else "credit",
            "amount_paise": int((to_paise(r.withdrawal) or 0) or (to_paise(r.deposit) or 0)),
            "ref_id": r.ref,
            "channel": "UPI",
        }
        for i, r in enumerate(bank)
    ]
    checks = [
        {"row": 0, "rule_id": "V05", "code": "opening_balance_missing", "severity": "warn"}
    ]
    return rows, _expect(expected_rows, checks=checks, metadata={"account_masked": "7679"})


LAYOUT_BUILDERS = {
    "standard": layout_standard,
    "renamed_columns": layout_renamed_columns,
    "reordered_columns": layout_reordered_columns,
    "single_amount_drcr": layout_single_amount_drcr,
    "single_amount_signed": layout_single_amount_signed,
    "extra_preamble_footer": layout_extra_preamble_footer,
    "indian_comma_amounts": layout_indian_comma_amounts,
    "date_formats": layout_date_formats,
    "multi_sheet": layout_multi_sheet,
    "slash_narration": layout_slash_narration,
    "masked_refs": layout_masked_refs,
    "no_opening_balance": layout_no_opening_balance,
}


def write_layout_variants(out_dir: str) -> dict[str, dict]:
    target_dir = os.path.join(out_dir, "_layouts")
    os.makedirs(target_dir, exist_ok=True)
    summaries = {}
    for name in LAYOUT_VARIANTS:
        builder = LAYOUT_BUILDERS[name]
        result = builder()
        if name == "multi_sheet":
            sheets, expected = result
            sheet_dir = os.path.join(target_dir, name)
            os.makedirs(sheet_dir, exist_ok=True)
            # xlsx with two sheets
            book = Workbook()
            created = datetime(2026, 1, 1)
            book.properties.created = created
            book.properties.modified = created
            first = True
            for sheet_name, sheet_rows in sheets.items():
                if first:
                    ws = book.active
                    ws.title = sheet_name
                    first = False
                else:
                    ws = book.create_sheet(sheet_name)
                for row_vals in sheet_rows:
                    ws.append(row_vals)
            book.save(os.path.join(sheet_dir, "bank.xlsx"))
            normalize_xlsx(os.path.join(sheet_dir, "bank.xlsx"))
            # CSV is single-sheet: keep the cover metadata preamble with the data sheet
            write_csv(os.path.join(sheet_dir, "bank.csv"), sheets["Cover"] + sheets["Sheet1"])
        else:
            sheet_rows, expected = result
            sheet_dir = os.path.join(target_dir, name)
            os.makedirs(sheet_dir, exist_ok=True)
            write_xls(os.path.join(sheet_dir, "bank.xls"), sheet_rows)
            write_xlsx(os.path.join(sheet_dir, "bank.xlsx"), sheet_rows)
            write_csv(os.path.join(sheet_dir, "bank.csv"), sheet_rows)
        write_json(os.path.join(sheet_dir, "expected.json"), expected)
        summaries[name] = expected
    return summaries


def generate_all(out_dir: str, seed: int) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    answers = {}
    for scenario_id in SCENARIOS:
        answers[scenario_id] = generate_scenario(scenario_id, seed, out_dir)
    answers["_layouts"] = write_layout_variants(out_dir)
    write_json(os.path.join(out_dir, "_manifest.json"), {"scenarios": sorted(SCENARIOS), "layouts": sorted(LAYOUT_VARIANTS)})
    return answers


__all__ = ["generate_scenario", "generate_all", "LAYOUT_VARIANTS"]
