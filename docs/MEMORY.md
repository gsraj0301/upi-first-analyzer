# MEMORY — Conversation Context & Decision Log

**Project:** Hisaab (हिसाब) — UPI-first statement reconciliation
**Maintained for:** future sessions / any collaborator or agent picking this up
**Started:** 2026-12-26
**Privacy note:** this file contains **no PII** from real statements (no account numbers beyond masked last-4, no names, emails, phone numbers, URNs or full refs). Real sample files live only in gitignored `sample/` on the owner's machine.

> **How to use this file:** read it first after `PHASE.md`; it records *why* decisions were made, what was observed and what is still open. Update the changelog (§10) whenever a decision changes or a phase exit is met.

---

## 1. Project in one paragraph

A mobile-friendly web app (SaaS) where an individual uploads their **bank statement** (HDFC Excel; PDF later) and their **UPI app statement** (Google Pay PDF), the app extracts and validates both, reconciles them deterministically, detects hidden bank fees/charges, categorises spending, and explains every match and mismatch in plain language with evidence (original line + rule). Money logic is deterministic, testable code; **AI is never used for calculation, matching or confirmation** (layout helper deferred to v2 and restricted to headers + masked skeleton). Working folder: `/home/raj/Documents/Intern projects/UPI_first_Analyzer`.

---

## 2. Chronological conversation log (2026-12-26)

### 2.1 Initial brief
- User presented a full project brief: problem (bank vs UPI records rarely match; late/batched settlement, fees/GST, refunds, failed txns, unreadable narrations like `UPI/4521/shop@okaxis`; hidden charges; Excel reconciliation), users (individuals, small merchants, accountants), flow (upload → preview/fix → analysis → dashboard → export), architecture (React → FastAPI → processing → analysis → Postgres; optional AI layout helper from processing using masked data only), stack (React+Tailwind+Chart.js, FastAPI, PostgreSQL/SQLite prototype, pandas, pdfplumber/PyMuPDF, openpyxl, RapidFuzz, pytest, Git), design rules (deterministic money code; AI never calculates; extraction in layers; running-balance check; matching order ref → amount → fee-adjusted → batch; evidence; privacy: no bank logins/PIN/OTP, mask account numbers, delete raw files, per-user isolation, password-protected PDFs, DPDP awareness), build phases 1–4, and open items (name, hosting, target users, banks; no real data → synthetic).
- User asked for the whole plan first + suggestions to improve it.

### 2.2 First plan pass — suggestions and early answers
Assistant inspected empty folder, researched (UPI app export availability, narration/RRN formats, hosting free tiers), and proposed: model unmatched by reason (UPI apps only show their own app's payments), reconciliation groups with rule IDs/evidence, RRN as primary key (not UTR) with per-bank narration parsing, integer paise + fee catalog with 18% GST, structured-input-first MVP, synthetic generator with ground-truth answer keys as top investment, pipeline lineage + validation gates, deletion/masking/DPDP controls, sync processing, SQLite→Postgres via Alembic, owner scoping tests, deterministic categories + user overrides, Excel/PDF exports with evidence appendix, free-tier hosting options.

User answers:
- Target user v1: **Individuals**.
- First data pair: **HDFC + GPay PDFs** (despite the two structured files option being recommended; user chose realistic pair).
- PDF parsing: **defer to Phase 3**.
- AI layout helper: **defer to v2**.
- Hosting: asked for pros/cons of free options.

Interpretation locked: both real targets are PDFs eventually, but the structured end-to-end loop is proven first using Excel + a structured GPay-shaped fixture from the synthetic generator; GPay PDF parser is Phase 3b.

### 2.3 Hosting research and decision
Researched Dec 2026 free tiers:
- **Render Free**: 750 instance-hrs/mo, 512 MB, sleeps after 15 min idle (~1 min wake), no persistent disk, free Postgres **expires after 30 days**, 5 GB/mo bandwidth (suspends if exceeded without card), outbound SMTP ports blocked, Singapore region, no card needed, commercial use OK.
- **Neon Free**: 1 GB storage/project, 100 CU-hrs/project/mo, scale-to-zero after 5 min, no expiry/pause; regions include Singapore (`aws-ap-southeast-1`), **no Mumbai**.
- **Fly.io Free**: $5/mo usage with card ($1 one-time 7 days without card), smallest 256 MB machine $2.19/mo fits, Mumbai `bom`, billing cliff after $5; managed PG $4 extra doesn't fit comfortably.
- **Railway**: $5/mo credits, no card, sleeps 5–10 min.
- **Vercel Hobby**: free but personal/non-commercial → Pro (~$20) for SaaS; use Cloudflare Pages for free commercial static hosting if needed.
- **Supabase Free**: **Mumbai region available**, 500 MB, pauses after 7 days inactivity (manual restore).
- **Google Cloud Run**: always-free 2M req/mo, 180k vCPU-s, 360k GiB-s, scale to zero, **Mumbai `asia-south1`** Tier-1 for free-tier compute, needs billing card; free egress allowance is North-America only (Mumbai egress negligible at MVP).
- Oracle Always Free (Mumbai ARM VM) free but self-managed/card friction; Koyeb new accounts require Pro $29 → rejected.

User said "Render and Neon is also interesting"; asked "finally Neon for deployment or Render which one" — clarified they are complementary: Render hosts the Docker app, Neon is the database. **Locked MVP stack: Render Free (web, Singapore) + Neon Free (Postgres, Singapore) + Neon pooled URL for app / direct URL for migrations.** Alternative if India residency needed later: Cloud Run Mumbai + Supabase Mumbai (no code change, Docker portable).

### 2.4 Real samples placed; findings
User placed `sample/` containing a real masked HDFC `.xls` statement (Nov 2026) and GPay statement PDF (Nov 2026). Assistant inspected read-only (no raw PII reproduced in docs):

**HDFC `.xls`** (legacy BIFF → needs `xlrd`, not openpyxl):
- Sheet `Sheet 1`, 163 rows × 7 cols; preamble rows 0–19 with account/branch/period metadata (`Statement From 01/11/2026 To 30/11/2026`, account masked, email/phone masked); **header row 20**: `Date, Narration, Chq./Ref.No., Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance`; row 21 all-asterisk mask; **data rows 22–144 = 123 txns**; footer rows with GSTN/registered office/`--- End Of Statement ---`.
- 118 DR / 5 CR; channels: UPI 115 (114 DR, 1 CR), NEFT 4 (3 CR, 1 DR), IMPS 1 CR, POS 1 DR, ACH 1 DR, IB BILLPAY 1 DR.
- Balance chain: **0 mismatches** over all 123 rows.
- Narration is **hyphen-delimited** `UPI-<name>-<VPA>-<bank/IFSC code>-<ref>-<remark>` with variable segment count (3–7; 6 common, names/remarks contain hyphens); ref and VPA are `*`-masked in this copy.
- Non-UPI rows (NEFT/IMPS/POS/ACH/IB) include some readable names in the masked copy → do not share further; keep local.
- No genuine bank fees this month; 4 naive keyword hits (`AMB`) were false positives inside a counterparty name → fee patterns must be token/segment-anchored.

**GPay PDF** (13 pages, A4, text-based, opens without password, empty metadata):
- `pdfplumber.extract_tables()` is useless (empty/degenerate); default `extract_text` merges words (`Paidto…`, `UPIreferencenumber:`) → need `extract_text(x_tolerance=2, y_tolerance=3)` or `extract_words` and regex on lines.
- **125 txn blocks**, each a date-anchored block: date line + detail (`Paid to` / `Received from` / `Self transfer to` + name + `₹amount`), time + `UPI reference number: <12 digits>`, bank line (`Paid by HDFC Bank 7679` / `Paid to Bank of India 0785` / `Paid by Bank of India …` / `Paid by State Bank of India XX84 | RuPay credit card`), optional `| Paid for … with UPI Circle` (73 rows).
- Counts: 116 paid, 8 received, 1 self-transfer. Linked hints: 112 from the reconciled HDFC account (111 paid + 1 self-transfer); 8 receipts → another linked bank account; 2 paid from another linked bank account; 3 paid from an SBI RuPay credit card. GPay refs are **unmasked** 12-digit in this sample. 4 amounts have decimals. No failed/pending/refund/cashback rows this month.
- Repeated page headers/footers (`Transaction statement`, summary `Sent ₹69,925.39 Received ₹33,946`, `Page X of 13`, note text).

**Manual reconciliation result (recorded as local acceptance expectation, `SPEC.md §11.1`):**
- Matching by same date + same amount (multiset): **112 / 114 HDFC UPI debits matched** GPay HDFC-linked debits; all same-day; exact amounts; 0 GPay leftovers. Sum HDFC UPI DR ₹51,411.84 vs GPay HDFC-linked debits ₹50,357.84 (gap = ₹959 + ₹95 = ₹1,054).
- Bank-only: 2 UPI debits on 10 Nov (₹959 and ₹95; one remark "BREAKFAST", normal UPI narration shapes → other UPI app) → O10; 1 UPI credit ₹144.25 on 13 Nov → O10; 8 non-UPI bank rows (ACH ₹16,839; IB BILLPAY ₹2,500; POS ₹2,000; NEFT DR ₹18,000 "OCT RENT"; NEFT CR ₹3,000/₹4,900/₹20,000; IMPS CR ₹30,000) → O05.
- App-only: 13 GPay rows → O03 (8 receipts to other account, 2 paid from other account, 3 from credit card).
- **Hidden charges: none in this month.** Fee detection must be proven with synthetic fixtures.
- With **unmasked HDFC original (user has it locally)**: the 112 pairs should surface as **M1 exact** via full RRNs; with masked copy they surface as **M5 likely** (amount+date+party).

### 2.5 Generalisation, hidden charges, trust & privacy discussion
- User: "don't optimize code for only this excel/pdf; learn from this and be ready for any HDFC excel and GPay pdf. Do you require more samples?" → Answer: one sample per side is enough for MVP; tolerant layout detection, grammar-based narration parsing, word-coordinate PDF parsing, provider adapters, synthetic layout-variation tests; optional future samples (second month with fees/refunds, other account type, HDFC PDF).
- User asked whether hidden charges appear in the sample and whether sample reconciliation is needed → answered: none found; run reconciliation on it as a local acceptance test (not committed); limitation due to masked bank refs.
- User relayed instructor's ("sir's") two priorities: **trust — why individuals will trust the site; data privacy — how we show we are not stealing/compromising data; top-level security; "that's why we don't have logins and stuff"**.
- Assistant proposed making **Trust & Privacy a first-class pillar**: no bank logins/OTP; raw never stored + visible Privacy Receipt; Private Session (no signup) by default; What-we-store page + one-click delete; honest evidence-first results; public data-flow/DPDP notice/security page/subprocessor list/security.txt; open-source engine; top-level security baseline (argon2id, CSRF, secure cookies, owner-scoped queries + isolation tests, strict headers/CSP, no PII logs, upload hardening, rate limits, dependency audits, incident runbook, ASVS self-review + friendly external review before launch, claim policy of honest wording only).
- User chose **Private Session by default, optional account** (via question tool) and confirmed they have the **unmasked HDFC original** locally.
- User asked for docs: `ARCHITECTURE.md`, `SPEC.md`, `PHASE.md`, `RULES.md`, `MEMORY.md` (this file), `TRUST_PRIVACY.md` and to proceed with Phase 0.

### 2.6 Phase 1 implementation (2026-12-26)
- Implemented deterministic core pipeline and synthetic fixtures per `PHASE.md` Phase 1; no DB/API/UI/matching-engine work.
- **Generator (`tools/synth`)**: emits per scenario HDFC-shaped `bank.xls`/`bank.xlsx`/`bank.csv`, GPay-shaped structured `upi.json`/`upi.csv` (PDF writer/parser deferred to Phase 3b), and `answer_key.json`. Added `--all`, `--layouts-only`, `--scenario`, `--out`, `--seed`; `--list` remains stdlib-only (subprocess test confirms no `openpyxl`/`xlwt`/generator import). 21 scenarios and 12 layout variants (`backend/tests/fixtures/layouts/`, committed synthetic fixtures). `writes.py` normalizes `.xlsx` zip timestamps and `docProps/core.xml` modified time → `--all` runs are byte-identical.
- **Schemas/processing**: `app/schemas/{common,table}.py` (`NormTxn`, `ProcessedRow`, `RowCheck`, `StatementMeta`); `app/analysis/money.py` (integer paise, Indian grouping, `gst_18` half-up, no floats); extractors (CSV/XLS/XLSX, binary sniff rejection, parse-error wrapping, caps, parity across formats); HDFC mapping (synonyms, preamble metadata, multi-sheet, blank/mask/footer skipping, mapping errors); normalizers for N01–N11; validators for V01–V09 returning pure keyed dicts.
- **Decisions made during implementation**: `RowCheck` carries semantic `code` in addition to catalog `rule_id`; hint canonical form `bank:<slug>:<last4>` / `card:<slug>` / `"unknown"` / `None`; N03 = missing/ambiguous direction, V07 = conflicting bank direction (both populated); N11 fee candidate uses longest pattern (catalog order tie-break), stored on `NormTxn.fee_candidate_type`, never sets `is_fee`; V02 tolerates dates up to `period_end + 1 day`; VPA regex excludes hyphens (`[A-Za-z0-9._*]+@...`) so hyphen-delimited narrations parse cleanly; UTR regex remains 16–22 alphanumeric (`^[A-Z0-9]{16,22}$`) so mixed-channel fixture uses 22-char UTRs; `password_pdf` scenario is meta `{"encrypted": true, "requires_password": true}` with empty rows and `expected_error {"stage": "upi_extract", "code": "pdf_password_required"}`; pipeline flags any row receiving checks and merges validator results for both bank and UPI docs; blank rows with only delimiter separators are skipped in mapping.
- **Tests**: added `tests/factories.py`, unit tests (`test_validators`, `test_extractors`, `test_hdfc_mapping`, `test_gpay_structured`, `test_rule_matrix` with positive+negative for every N01–N11/V01–V09, AST purity check), golden tests (`test_synth_scenarios`, `test_layouts`, `test_synth_cli`); `pytest` → 206 passed; `ruff` clean; `mypy app/analysis app/schemas app/processing` clean; CLI `--all` determinism verified via `diff -rq`; CI workflow gained synth `--all` smoke step. No commit/push made for Phase 1 (awaiting user request).

### 2.7 Phase 2 implementation & closure (2026-12-26 – 2026-12-27)
- Implemented Phase 2 per `PHASE.md`: ORM models + Alembic migration `alembic/versions/0001_phase2_schema.py` for owners/users/sessions/consents/documents/import_rows/transactions/audit_events/user_category_rules with FK cascade, indexes, and consent unique constraint.
- Auth/session: `POST /api/session/private`, `/api/auth/register|login|logout|me`, argon2id passwords (`argon2-cffi`), HttpOnly/SameSite=Lax (Secure in prod) cookie, CSRF on mutations, session rotation on register/login, lazy `purge_expired()` at start of every DB route (idempotent), private→account upgrade keeps data.
- Upload service: `POST /api/documents` multipart with caps (10 MB / 5,000 rows), magic-byte + extension checks, PDF unsupported with plain error, consent_version enforcement, HDFC Excel and structured GPay JSON/CSV via Phase 1 pipeline, derived rows/transactions persisted (no raw file storage; HMACs only), Privacy Receipt generated from DB counts, file-level errors mapped to plain-language 422s.
- Row APIs: `GET rows` (flagged-first), `PATCH row` (allowed cells only, revalidate + update txn, skip row excludes txn), `confirm` (409 `error_checks_remain` while error checks exist), `DELETE document` (cascade; `force=true` also deletes referencing `reconciliation_runs` rows).
- Privacy: `GET /api/privacy/summary` (live counts, docs/expiry, retention, region, subprocessors, consent/history), `POST /api/privacy/delete-all` (keeps account+consent+audit, returns counts), `DELETE /api/account` (password confirm, hard deletes owner), `GET /api/audit` (owner-scoped, ID-only detail).
- Security: strict CSP/headers middleware, upload Content-Length precheck, no-PII logging filter, rate limits (login/register/upload), error envelope `{error:{code,message,details}}`, `.env.example`, `.gitignore` for secrets/dist/static.
- Frontend: React mobile-first SPA (landing, consent+upload with disabled/annotated PDF password field, row preview/fix flagged-first with inline save/skip/confirm, Privacy centre with counts/docs/delete-all/account/register/login/audit), ESLint + html-validate + stylelint + tsc + vite build clean.
- **Phase 2 closure fixes (2026-12-27):** added two-owner isolation API test (documents/rows/patch/confirm/delete/privacy/audit/delete-all); strengthened raw-file test to upload >1 MB CSV with a temp spool dir, assert spool empty after request, absence of `LargeBinary` columns, and HMAC-only persistence; added `html-validate` + `stylelint` to `npm run lint` (Node-18-compatible pinned versions); fixed consent checkbox being blocked by form `onClick` preventDefault (now `onSubmit`); fixed Privacy-centre Open/Delete using stale `documentId` state; added disabled PDF password field; force delete now deletes referencing runs.
- **Decisions**: naive UTC datetimes stored, serialized with `Z`; app-level HMAC uses `provider:masked` because only last-4 is extracted (full account unavailable in Phase 2); consent committed before processing; status values used are ok/flagged/skipped (SPEC `fixed` noted but unused); deletion uses DB FK cascade with `PRAGMA foreign_keys=ON` for SQLite; Phase 3a child tables must cascade on run deletion for `force=true`.
- **Verification (2026-12-27):** backend ruff clean, `mypy app/analysis` clean, `pytest` **237 passed** (31 Phase 2 API tests); frontend lint (ESLint + html-validate + stylelint), typecheck, build clean on Node 18.19.1; headless Chromium mobile-viewport (390×844) E2E `BROWSER_E2E_OK`: Private Session → upload `broken_balance_row` → fix V04 row → confirm → Privacy Receipt → open doc from Privacy centre → delete-all.
- Note: earlier text in this section claimed isolation tests existed before closure; they were added during closure on 2026-12-27.

### 2.8 Phase 3a implementation (2026-12-27)
- Implemented deterministic engine: P0 partition, M1/M2/M4a/M5/M4b/M3 passes, open-item classifier O01–O10/O99, fee rules F01–F11 with anchored tokens/guards/GST 18%/pairing, categories taxonomy/seeds/precedence/user rules/overrides/evidence, and `ReconciliationResult` evidence/arithmetic.
- Added Phase 3a ORM models and migration `0002_phase3a_schema.py` (`9a3b7c2d4e1f`): `reconciliation_runs`, `match_groups`, `group_members`, `evidence`, `fee_findings`, with cascade deletes; `force=true` document deletion clears runs and children.
- Reconciliation API: create/list/detail/groups/decision with owner scoping, confirmed + kind validation, transitive group isolation, deterministic ordering, stats totals, accept/reject persistence and audit logging. Category API: taxonomy, summary, `GET /api/transactions` (added for UI), rule CRUD, transaction override + optional saved rule.
- Frontend: `ReconcileView` (confirmed bank/UPI selectors, window, run history, summary cards, Exact/Suggested/Open-by-reason/Fees tabs, evidence drawer with quotes/rule/calculations, accept/reject) and `CategoriesView` (search, inline category edit, save-rule checkbox, rule management). `App.tsx` wire-up keeps Upload statement always available plus Reconcile/Categories navigation.
- Tests added: `tests/golden/test_phase3a_golden.py` (24 tests over synthetic scenarios/answer keys + determinism), `tests/api/test_phase3a.py` (6 tests incl. owner isolation, cascade, override/rule persistence), `tests/unit/test_phase3a_rules.py` (12 tests for fee/GST/refund/M4/M5/category/open rules). Fixed Phase 2 force-delete test to insert a real `reconciliation_runs` row instead of `CREATE TABLE`.
- Bugs/decisions resolved during implementation:
  - `FeeFinding.sort_order` was missing from ORM despite migration; added (Integer default 0) for deterministic ordering.
  - Run stats initialize `accepted_groups=0`/`rejected_groups=0`; created runs still require confirmed docs and usable rows.
  - M5 ambiguity marks the bank row and all candidate UPI rows O08 with candidate IDs (and symmetric side where applicable).
  - Refund window test: late refund outside refund window falls to O07; M4 first-pass refund group links original M1 when present. `O07` bound is `window_days < gap <= max(refund_window_days, 7)`.
  - Rejecting a suggested batch emits normal open reasons; non-UPI bank settlement is O05, UPI rows O09.
  - Synthetic `fee_adjusted_match` fixture corrected to bank ₹531.00 (`53100` paise) for exact GST arithmetic.
  - Category evidence uses descriptive system rules (`C-#### (category: keyword)`); refund token (`REFUND-TOKEN`) precedes income; user rules check counterparty → narration → vpa; business indicators are prefix-tolerant (including MERCHANT); initial ruleset remains `1.0` because these align the initial Phase 3a implementation with answer keys.
- Verification (final gates, 2026-12-27): fresh SQLite Alembic upgrade to `9a3b7c2d4e1f` created all Phase 3a tables; backend `ruff check .` clean, `mypy app/analysis` clean, **279 pytest passed**; frontend `npm run typecheck`, `npm run lint` (ESLint + html-validate + stylelint), `npm run build` clean; mobile-viewport Playwright synthetic E2E `BROWSER_E2E_PHASE3A_OK` verified fee/details, evidence drawer, category override/rule CRUD, privacy counts, batch accept/reject, open filters/evidence; Phase 2 regression `BROWSER_E2E_OK` also passed. Real-sample local acceptance remains to record.
- **Local acceptance note:** `sample/` remains gitignored; real-sample local acceptance was recorded in §2.9 after the Phase 3b PDF parsers landed (HDFC 123 rows / GPay 125 rows, M1 = 112 exact, fees = 0).

---

### 2.9 Phase 3b implementation (2026-12-27)

- **PDF adapters** (`backend/app/processing/pdf/{reader,gpay,hdfc}.py`): GPay word-coordinate block parser (date-anchored blocks, `Paid to`/`Received from`/`Self transfer to` detail parsing, UPI ref from `UPI reference number:`, `Paid by <Bank> <last4>` hints, `| remark`, cross-page dedupe, page cap, `Status:` marker for synthetic non-success rows) and HDFC PDF parser (period/account preamble, column extraction incl. `STATEMENT SUMMARY` footer stop, wrapped narration), both via `process_upi_pdf`/`process_bank_document` pipeline with `parser_version` `gpay_pdf@1` / `hdfc_pdf@1`.
- **Password path** (`backend/app/api/routes/documents.py`, `backend/app/core/rate_limit.py`): `pdf_password` form field, server-side max-2-attempts rate limiting keyed `pdf_password:owner:{id}` (peek before parse; record on invalid), 3rd wrong → 429 `rate_limited` + Retry-After; missing password (`pdf_password_required`) not counted; in-memory decrypt only; no password logging.
- **Frontend** (`frontend/src/App.tsx`, `frontend/src/lib/api.ts`): `.pdf` allowed for both document kinds, `pdfPassword` state, password prompt when `pdf_password*` errors, enabled only when a `.pdf` is selected.
- **Tests/fixtures**: committed synthetic PDF fixtures (`backend/tests/fixtures/pdf` 21 scenarios + `pdf_extra` edge cases incl. encrypted, empty, non-matching), 12 new unit tests (`test_pdf_parsers.py`, `test_hdfc_mapping.py`), 7 API tests (`test_phase3b_pdf.py`), golden tests extended with PDF parity/determinism/multipage/committed-fixture checks; `tests/conftest.py::upload_file` gained `pdf_password` param.
- **Real-sample parser bugs found via local acceptance and fixed:**
  1. GPay amount/counterparty extraction used the *first* number in `detail`; names containing digits (e.g. `SALON 99 SEVEN WELLS ₹100` → ₹99; `Bank of India 0785 ₹2,500` → ₹78) stole the amount. Fix: prefer the `₹`-marked amount (`_RUPEE_AMOUNT`) with bare-number fallback, and cut the counterparty at the ₹ amount.
  2. HDFC `extract_ref` returned the first `full`-quality token from narration tokens; payee tokens like `SMRITILAMA5151OKAXIS` match the UTR shape and shadowed the trailing 12-digit RRN (`632790488395`). Fix: RRN tokens return immediately; ref_cell still wins when full.
- **Local acceptance (`LOCAL_ACCEPTANCE_OK`, fresh DB, port 8014):** HDFC parses 123 rows (115 UPI + 8 non-UPI), balance chain ok, period 2026-11-01..30; GPay parses 125 rows (117 debit incl. 1 self-transfer / 8 credit), period ok, hints `bank:hdfc:7679`=112, `bank:bank_of_india:0785`=10, `card:sbi`=3; reconciliation: **M1 = 112 exact, open = 24 (O03 = 13, O05 = 8, O10 = 3), fee findings = 0** — matches SPEC §11.1 counts. Deviation from SPEC text: SPEC §11.1 predicted the masked shared copy surfaces via M5; this copy keeps full 12-digit RRNs on both sides (only VPAs/narration masked), so pairs match via M1 — SPEC and acceptance expectations corrected accordingly.
- **Verification:** pytest **309 passed** (305 + 4 new regression tests for the two real-sample bugs), ruff clean, mypy `app/analysis` clean; frontend typecheck/lint/build clean; E2E `BROWSER_E2E_PHASE3B_OK` (bank PDF upload/confirm, encrypted GPay required→wrong→correct flow), `BROWSER_E2E_PHASE3A_OK`, `BROWSER_E2E_OK` all green. `sample/` gitignored; no real statement data committed.

---

## 3. Locked decisions register

| # | Decision | Value | Where documented |
|---|---|---|---|
| D1 | v1 target user | Individuals (merchants later, rules M3/schema already support) | SPEC §2 |
| D2 | First real targets | HDFC bank statement (Excel now, PDF Phase 3b) + Google Pay PDF | SPEC §1, PHASE 3b |
| D3 | Structured loop before PDFs | HDFC Excel + synthetic GPay-shaped structured fixture → then GPay PDF/HDFC PDF in 3b | PHASE |
| D4 | AI layout helper | Deferred to v2; headers + masked skeleton only; never money logic | ARCH §4.6, TRUST §2 |
| D5 | Login model | Private Session (no signup, TTL 24 h) default; optional account (email + argon2) upgrades session | ARCH §5.4, SPEC §6.1, TRUST §4 |
| D6 | Money | Integer paise (`BIGINT`), positive amounts + direction, Decimal only at parse boundary, GST 18% half-up | RULES §1, SPEC §5.1 |
| D7 | Matching | Ordered passes P0→M1→M2→M4→M5→M4'→M3→O-rules; auto only unambiguous; suggestions require user decision | RULES §4–5 |
| D8 | Timing | Window default 2 days; refund window 14 days; fuzzy threshold 85; GST 18% | RULES §2, §6 |
| D9 | Raw data | Never persisted; derived rows only; account masked to last-4 + HMAC | TRUST §3 |
| D10 | Retention | Private session data 24 h; account documents 30 days default; user can delete sooner | TRUST §3, SPEC §5.3 |
| D11 | Data residency | Singapore (Render + Neon) for MVP; India swap documented (Cloud Run Mumbai + Supabase Mumbai) | ARCH §11, TRUST §9 |
| D12 | Processing | Sync in-request; caps 10 MB / 5 000 rows / 200 pages; lazy purge on requests | ARCH §12 |
| D13 | Stack | React 18 + Vite 5 + TS + Tailwind 3 + Chart.js 4; FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2; Postgres (Neon) / SQLite local; xlrd, openpyxl, pdfplumber, pandas (plumbing only), RapidFuzz, hypothesis | ARCH §9 |
| D14 | Providers | Provider adapter per bank/app (`parser_id`/`parser_version`); generic CSV/XLSX/PDF-text + manual column mapping fallback | SPEC §6.2 |
| D15 | Categories | 17 fixed taxonomy ids; deterministic keyword rules + user rules/overrides; no AI | RULES §7 |
| D16 | Ruleset versioning | Initial `1.0`; bump on any rule change; stored on runs | RULES §2, §9 |
| D17 | No email in MVP | Render Free blocks SMTP → password auth only; HTTPS email API later | ARCH §11.3, PHASE |
| D18 | Docs set | `ARCHITECTURE.md`, `SPEC.md`, `PHASE.md`, `RULES.md`, `MEMORY.md`, `TRUST_PRIVACY.md` under `docs/` | this repo |
| D19 | Product name | Working title "UPI-First Finance Analyzer" (final name TBD) | SPEC §14 |
| D20 | Deployment | Render Free web + Neon Free Postgres, Singapore; `render.yaml`; Docker single service | ARCH §11, D11 |
| D21 | Phase 1 GPay fixture | Structured `upi.json` + `upi.csv` only; GPay PDF writer/parser + encrypted PDF path deferred to Phase 3b (`password_pdf` uses meta + `expected_error`) | SPEC §10.1, PHASE 1 |
| D22 | Row-check object | `RowCheck(row_index, rule_id, code, severity, message, fields=())`; row flagged if any check; errors block confirm | SPEC §9.1, RULES §3.2 |
| D23 | Hint format | `bank:<slug>:<last4>`, `card:<slug>`, `unknown` (present but unrecognised), `None` (absent) | SPEC §5, RULES N10 |
| D24 | Direction checks | N03 = missing/ambiguous direction; V07 = conflicting direction (both withdrawal and deposit populated) | RULES N03/V07 |
| D25 | Phase 3a schema | One migration adds Phase 3a tables with FK cascade to runs; `sort_order` on `match_groups`/`fee_findings`; force document delete removes runs + children | SPEC §5.4, ARCH §7 |
| D26 | Phase 3a initial rule clarifications | Descriptive `C-#### (category: keyword)` evidence; refund token before income; M5 ambiguity marks both sides O08; business indicators prefix-tolerant incl. MERCHANT; initial ruleset stays `1.0` | RULES §4.5, §6.3, §7.3 |
| D27 | Transaction listing API | `GET /api/transactions` returns owner-scoped newest-first transactions to power Categories UI | SPEC §8.4 |
| D28 | Phase 3a local acceptance fixture | Use structured GPay extraction in dev until Phase 3b PDF parser exists; record real-sample result in MEMORY | PHASE 3a, MEMORY §2.8 |
| D29 | Subscription detection | S01–S09 rules (video, music, cloud, gym, dating, news, SaaS, gaming, generic); UPI debit recurrence chain (2+ occurrences, ~30-day interval ±7 days, amount tolerance per rule); monthly/yearly cost estimate; persisted as `subscription_findings` | SPEC §6.9, ARCH §4.4/§7 |

---

## 4. Sample facts quick reference (sanitised)

| Item | Value |
|---|---|
| HDFC file | `sample/Acct Statement_7679_26122026_16.16.24.xls` (legacy BIFF; xlrd) |
| HDFC layout | Header row 20; data rows 22–144 (123); mask row 21; period 01–30 Nov 2026; footer `--- End Of Statement ---` |
| HDFC columns | Date, Narration, Chq./Ref.No., Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance |
| HDFC counts | 114 UPI DR, 1 UPI CR, 3 NEFT CR, 1 NEFT DR, 1 IMPS CR, 1 POS DR, 1 ACH DR, 1 IB BILLPAY DR; balance chain 0 mismatches |
| HDFC narration shape | `UPI-<name>-<VPA>-<bankcode>-<ref>-<remark>`; hyphen delimiter; masked refs/VPA; non-UPI rows partially unmasked (keep private) |
| GPay file | `sample/gpay_statement_20261101_20261130.pdf` (13 pages, text-based, no password) |
| GPay block shape | Date line + detail + `₹amount`; time line + `UPI reference number:`; bank line; optional `Paid for … UPI Circle` |
| GPay counts | 125 txns: 116 paid, 8 received, 1 self-transfer; 112 linked to HDFC acct, 8 receipts to other linked acct, 2 paid from other acct, 3 paid from SBI RuPay card; 73 remarks; 4 decimal amounts; 0 failed/pending/refund |
| Reconciliation expectation | M1 = 112 exact matches (full 12-digit RRNs intact on both sides in the shared copy — only VPAs/narration masked; M5 would apply only if bank refs were masked); open = 24: O10 = 3 (2 bank UPI DR ₹959/₹95 on 10 Nov + 1 bank UPI CR ₹144.25 on 13 Nov), O05 = 8 non-UPI bank rows, O03 = 13 external GPay rows; fees = 0 |
| Hidden charges in sample | None |
| Sample status | `sample/` gitignored; never committed/shared; unmasked HDFC original exists on user's machine |

---

## 5. Working agreements / guardrails for future sessions

1. Read `PHASE.md` + relevant doc before coding; keep docs and code in sync.
2. **Never commit real statement data** or put it in fixtures/logs/tests; CI uses synthetic only. `sample/` is ignored.
3. No comments/notes with PII; don't echo sample narrations/names/refs/emails in chat or docs.
4. Any rule change → bump `RULESET_VERSION` (and parser version if parsing changed) + update `RULES.md` + answer keys.
5. No floats in money paths; no pandas/AI/DB/HTTP inside `app/analysis`.
6. Every query owner-scoped; add isolation tests for new endpoints.
7. New feature must update SPEC/PHASE (and TRUST_PRIVACY if data/purpose/retention changes).
8. Only commit when the user explicitly asks; verify tests/lint/typecheck before claiming done.
9. Local toolchain: Python 3.12.3, Node 18.19.1 (keep frontend toolchain Node 18-compatible: Vite 5, ESLint 9), Git 2.43.
10. When the user says "plan first", present plan + open questions before editing files.

---

## 6. Glossary (quick)

- **Owner**: tenancy principal; `kind=private` (TTL) or `kind=account`.
- **Private Session**: no-signup default mode; data has a 24 h TTL and is purged lazily on API requests (no scheduled cron in v1 — expiry is not guaranteed auto-deletion until a scheduler is added).
- **RRN**: 12-digit UPI reference; primary exact-match key; `ref_quality=full` required for M1.
- **Linked-account hint**: GPay bank/card line (`Paid by HDFC Bank 7679`, etc.) → `linked_account_hint`; drives O03 (other linked account/card).
- **Match group**: output unit `{type: exact|fee_adjusted|refund|likely|batch|open, status: auto|suggested|accepted|rejected, rule_id, reason_code?, evidence[]}`.
- **Open item reasons**: O01 app_failed, O02 app_pending, O03 other_linked_account, O04 bank_charge, O05 bank_missing_in_app_other_channel, O06 amount_diff_ref_match, O07 date_out_of_window, O08 ambiguous_candidates, O09 app_missing_in_bank, O10 bank_missing_in_app, O99 unknown.
- **Fee findings**: F01 sms_alert_charge, F02 min_balance_penalty, F03 debit_card_fee, F04 statement_passbook_charge, F05 mandate_bounce, F06 cheque_return, F07 pg_settlement_fee, F08 cash_branch_service_charge, F09 gst_on_fee, F10 fee_plus_gst_pair, F11 suspected_charge.
- **Subscription findings**: S01 video_streaming, S02 music_streaming, S03 cloud_storage, S04 gym_fitness, S05 dating_social, S06 news_media, S07 software_saas, S08 gaming, S09 generic_subscription; detected via UPI debit recurrence chain (2+ occurrences, ~30-day interval ±7 days); estimated monthly/yearly cost shown on Dashboard + Reconcile Subscriptions tab.
- **Privacy Receipt**: per-upload DB-truth summary of what was read/stored/discarded + expiry.

---

## 7. Open questions / pending decisions

| # | Item | Owner | Status |
|---|---|---|---|
| Q1 | Product name | User | Locked — **Hisaab** (हिसाब). Name drives the ledger-like design: teal primary, warm-paper background, red-is-rare, privacy receipt visible, no neon/padlock clichés. See `PHASE.md` / design notes for the locked palette. |
| Q2 | Legal entity / real identity + grievance officer email + security contact | User | Open — required before public launch |
| Q3 | Residency: stay Singapore free stack or switch to India stack before external users | User | Open — free stack OK for personal/sample testing with disclosure |
| Q4 | Second sample(s): another HDFC month with fees/charges or refunds, HDFC PDF statement | User | Optional, would strengthen Phase 3b fixtures |
| Q5 | Password reset/email verification path (HTTPS email API) | User | Open — post-MVP |
| Q6 | TOTP 2FA for accounts | User | Backlog |
| Q7 | Whether to open-source parser/engine publicly | User | Suggested as trust measure; not decided |
| Q8 | Legal review of DPDP notice/consent/breach procedure | User | Before public launch |
| Q9 | Docker build verification on a machine with Docker | Dev | Phase 0/4 — verify if Docker available locally |
| Q10 | Website redesign + test with a new sample | Dev | **Todo** — Redesign the Hisaab website/UI per locked design palette (teal `#0F766E`, warm-paper `#FAF8F4`, red-is-rare, tabular-num money), then test end-to-end with a new HDFC + GPay sample (not the committed `sample/` files) to confirm generalization. |

---

## 8. Useful commands

```bash
# backend (from repo root)
cd backend
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --reload
.venv/bin/pytest -q
.venv/bin/ruff check .
.venv/bin/mypy app/analysis

# frontend (from repo root)
cd frontend
npm install
npm run dev
npm run lint && npm run typecheck && npm run build

# synthetic tooling (from repo root; use backend venv for third-party writers)
python3 -m tools.synth.cli --list
backend/.venv/bin/python -m tools.synth.cli --scenario happy_exact_ref --out /tmp/synth --seed 42
backend/.venv/bin/python -m tools.synth.cli --layouts-only --out /tmp/upi-layouts
backend/.venv/bin/python -m tools.synth.cli --all --out /tmp/upi-synth --seed 42

# docker local (when Docker available)
docker compose up db
docker build -t upi-analyzer .
```

---

## 9. Phase log

- **2026-12-26** — Planning completed across sessions; docs written (Phase 0 deliverables); repo scaffolded (backend FastAPI skeleton + tests + alembic, frontend React/Vite/TS/Tailwind/Chart.js shell, `tools/synth` stub, Dockerfile, compose, render.yaml, CI, `.gitignore`); local verification of Phase 0 gates recorded in `PHASE.md`.
- **2026-12-26 (verification)** — Phase 0 gates passed locally: ruff/mypy/pytest (2 passed)/alembic upgrade on SQLite/synth `--list` (21 scenarios); frontend lint/typecheck/build clean on Node 18.19.1 after pinning ESLint toolchain (avoided ESLint 9.39 transitive packages requiring Node 20+); `git init -b main` done, `sample/` confirmed ignored, **no commit**. Docker CLI absent locally → image build deferred to Phase 4 / Q9. Doc inconsistencies fixed: ARCH "Patent DB" typo, `category_rule` added to SPEC/ARCH transactions, `fee_adjusted_match` scenario added, O99 fallback aligned.
- **2026-12-26 (Phase 1)** — Implemented synthetic generator (+ deterministic xlsx), schemas, money helpers, extractors, HDFC mapping, N01–N11 normalizers, V01–V09 validators, pipeline, tests (206 passed; ruff/mypy clean; `--all` byte-deterministic); committed synthetic layout fixtures regenerated; docs (SPEC/RULES/PHASE/MEMORY) synced; CI synth smoke added. **Phase 1 code uncommitted** awaiting user request.
- **2026-12-26 (Phase 2)** — Implemented models/migration, auth/Private Session, upload/preview/fix/confirm/delete, privacy APIs, security baseline, frontend flow, 29 API tests (235 total). Initially closed with gaps: no isolation test despite note, weak raw-file assertion, no HTML/CSS lint, browser E2E unverified.
- **2026-12-27 (Phase 2 closure)** — Fixed gaps: added two-owner isolation test, strengthened raw-file/temp-spool test, `force=true` clears referencing runs, added HTML/CSS lint, fixed consent checkbox + Privacy-centre stale-state bugs, added disabled PDF password field, ran mobile-viewport Chromium E2E (`BROWSER_E2E_OK`). Gates: ruff clean; mypy analysis clean; **237 pytest passed**; frontend lint/typecheck/build clean. **Phase 2 complete.**
- **2026-12-27 (Phase 3a implementation)** — Implemented matching/open-items/fees/categories engine, Phase 3a migration + models, reconciliation/category APIs and UI; added golden/API/unit tests and fixed `FeeFinding.sort_order`, run stats initialization, M4/M5 edge behavior, synthetic fee-adjusted fixture arithmetic, and Phase 2 migration-table test. Final gates: ruff/mypy clean, **279 pytest passed**, fresh Alembic upgrade, frontend typecheck/lint/build clean, synthetic mobile E2E `BROWSER_E2E_PHASE3A_OK` and Phase 2 regression `BROWSER_E2E_OK`. Real-sample local acceptance pending; docs synced.
- **2026-12-27 (Phase 3b)** — GPay + HDFC PDF adapters (`gpay_pdf@1`/`hdfc_pdf@1`), PDF password max-2-attempts rate limiting, frontend PDF upload/password UI, synthetic PDF fixtures + 21 new tests; fixed two real-sample parser bugs (GPay digits-in-name amount theft; HDFC UTR-token shadowing the RRN). Final gates: **309 pytest passed**, ruff/mypy clean, frontend typecheck/lint/build clean, E2E `BROWSER_E2E_PHASE3B_OK`/`BROWSER_E2E_PHASE3A_OK`/`BROWSER_E2E_OK` green, real-sample local acceptance `LOCAL_ACCEPTANCE_OK` (M1 = 112, open = 24, fees = 0 per SPEC §11.1). SPEC §11.1 masked-copy M5 premise corrected (refs are full in this copy). **Phase 3b complete.**
- **v1 scope locked (2026-12-27):** Private Session only — no accounts/login UI in v1 (auth code exists but is not exposed), no PDF export, no saved user rules UI, no audit UI, no scheduled purge cron (lazy purge only; 24 h claim softened), no delete-account button (delete-all remains for Private Session). Hidden bank charges (F01–F11 fee findings) surface in the dashboard as "charges you may have missed." Third-party counterparty data notice added to privacy text (names/UPI IDs of non-consenting individuals stored from your statements; retained for your session TTL). Deletion-log policy (SPEC §9.4) recorded but deferred: on delete, remove all financial content; keep only a content-free "account deleted on this date" minimal log; purge it after 12 months.
- **Phase 4 started (2026-12-27):** Hisaab brand kit implemented (name swap, Tailwind palette tokens, DashboardView with fee findings + spend-by-category doughnut, PrivacyView/SecurityView trust pages). Render app deployed; Neon project `bold-wave-66298709` linked via `neon init`. Consent version mismatch bug fixed (2026-12-26 → 2026-12-27) — uploads now succeed. Render env vars (`DATABASE_URL`, `MIGRATION_DATABASE_URL`, `APP_SECRET`) pending in Render dashboard for DB-backed upload/reconcile. **Phase 4 UI redesign (2026-12-27):** Navbar on all pages (session links: Upload/Matches/Dashboard/Categories/Privacy centre; public links: Privacy/Security/Terms; mobile hamburger; LogoMark home), Footer on all pages ("Made by Raj G man", Privacy/Security/Terms links), new LandingPage (hero + PreviewCard + How it works + What you get + CTA + GitHub issues link), self-contained UploadView (segmented statement-type control, drag & drop / browse file, PDF password only when PDF file selected, consent label with "Read the privacy notice" button, one primary "Upload and preview" submit, provider always 'auto'), rewritten DashboardView (max four summary cards — Matched / Please check / Not matched / Bank charges; doughnut + data-table alternative; fee findings; run details in collapsible `<details>`), new TermsView (plain-language terms v2026-12-27, session-gate skip), PrivacyView/SecurityView (accessible outside session gate), inline SVG icon set (CheckCircle, Eye, Help, Receipt, Upload, Merge, Chart, Shield, FileOff, Search, Menu, Close, ArrowRight, File, Bank, Phone, LogoMark). Inline style tokens added to `tailwind.config.js` and hardcoded in `index.css` (stylelint rejects `theme()` function). Smoke-tested headless (landing, upload, dashboard, reconcile, terms, mobile menu); screenshots saved. **Testing with a new (not committed) HDFC + GPay sample pair to confirm generalization remains pending.** Q10 added: website redesign + test with new sample.

---

## 10. Changelog for this file

| Date | Change |
|---|---|
| 2026-12-26 | Initial creation: conversation log, decisions D1–D20, sample facts, working agreements, open questions |
| 2026-12-26 | Added §2.6 Phase 1 implementation log, decisions D21–D24, Phase 1 phase-log entry, updated useful commands |
| 2026-12-26 | Phase 2 implemented end-to-end (models/migration, auth, upload, row fix/confirm, privacy, security, frontend, tests, docs) |
| 2026-12-27 | Phase 2 closure: isolation/raw-file/force-delete tests, HTML/CSS lint, frontend bug fixes, browser E2E, docs status updated; Phase 2 marked complete and Phase 3a queued |
| 2026-12-27 | Phase 3a implementation: engine/API/UI/tests, migration, synthetic E2E; docs synced with rule/API/schema clarifications; local acceptance and final full gates pending |
| 2026-12-27 | Phase 3b: GPay + HDFC PDF adapters, password path, synthetic PDF fixtures + 21 tests; real-sample acceptance OK (M1=112, open=24, fees=0); two parser bugs fixed (GPay digits-in-name amount theft; HDFC UTR-token shadowing RRN) |
| 2026-12-27 | v1 scope locked: Hisaab name + design palette locked; Private Session only (no accounts/login UI, no PDF export, no saved rules UI, no audit UI); Option B purge (lazy only, no scheduled cron, softened 24h claim); third-party counterparty notice added; deletion-log policy recorded (SPEC §9.4); hidden charges surface on dashboard; docs (TRUST_PRIVACY, SPEC, PHASE, ARCHITECTURE, MEMORY) synced |
| 2026-12-27 | Phase 4: Hisaab brand kit + DashboardView (fee findings + spend-by-category) + PrivacyView/SecurityView trust pages; Render app deployed, Neon project `bold-wave-66298709` linked; consent version mismatch bug fixed; **UI redesign (Q10):** Navbar/Footer on all pages, LandingPage, self-contained UploadView, rewritten DashboardView, TermsView, PrivacyView/SecurityView outside session gate, inline SVG icons, style tokens — smoke-tested headless; **export omitted from v1**; testing with new HDFC+GPay pair pending. |
| 2026-12-28 | Hidden subscriptions feature: backend `subscriptions.py` (S01–S09 rules, recurrence chain detection, monthly/yearly cost), engine integration, `subscription_findings` ORM model + migration `0003`, service persistence/serialization, frontend `SubscriptionFinding` type + Dashboard stat card/section + ReconcileView Subscriptions tab; removed `max_documents_per_owner` cap (was 3 docs) with docs + test updates; all backend tests + frontend typecheck/lint pass; committed and pushed to GitHub |
