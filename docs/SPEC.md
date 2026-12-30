# SPEC — Product & Behaviour Specification

**Project:** UPI-First Finance Analyzer (working title)
**Status:** Phase 0 baseline (locked 2026-12-26)
**Related:** `ARCHITECTURE.md`, `RULES.md`, `TRUST_PRIVACY.md`, `PHASE.md`, `MEMORY.md`

---

## 1. Overview

A mobile-friendly web app where an individual uploads two files for the same period — a **bank statement** and a **UPI app statement** — and gets:
1. A cleaned, validated view of both statements (with flagged rows to fix).
2. Reconciliation: exact matches, fee-adjusted matches, likely matches (user confirms), and unmatched items explained by reason.
3. Bank fee/charge detection with plain-language evidence.
4. Deterministic spend categorisation with user corrections.
5. Hidden recurring-subscription detection with plain-language evidence (e.g. Netflix, Spotify, gym, cloud storage).
6. Dashboard + a privacy receipt. (Exportable report omitted from v1 per user decision.)

**v1 data targets:** HDFC bank statements (Excel; PDF in Phase 3b) and Google Pay statements (PDF). **v1 user:** individuals reconciling their own account. **v1 default mode:** Private Session (no signup), optional account to keep history.

---

## 2. Goals and non-goals

### Goals
- Explain every difference between bank and UPI app records in plain language with evidence.
- Never force a match; distinguish `auto`, `suggested`, and `open`.
- Surface hidden bank charges, including fee + 18% GST pairs.
- Surface hidden recurring subscriptions (video/music streaming, cloud, gym, SaaS) and estimate monthly/yearly cost.
- Be layout-tolerant: handle other HDFC Excel/PDF variants and GPay PDFs, not just one sample.
- Prove privacy by design: raw files never stored, minimal derived data, visible receipts, easy deletion.

### Non-goals (v1)
Bank logins/scraping, PIN/OTP, payment initiation, tax filing, investments advice, card statements, OCR for scanned images, mobile native apps, merchants/batch settlements (rule M3 exists but merchant workflows are later), AI-driven matching/categorisation, manual linking of arbitrary rows (backlog), multi-bank/multi-account netting.

---

## 3. Glossary

| Term | Meaning |
|---|---|
| Bank document | Uploaded bank statement (HDFC `.xls`/`.xlsx`/CSV; PDF in Phase 3b) |
| UPI document | Uploaded UPI app statement (GPay PDF; later others) |
| Normalized transaction | Canonical row (fields in §5) from either side |
| Owner | Tenancy principal: a Private Session principal (`kind=private`) or an account principal (`kind=account`) |
| Private Session | No-signup mode; data has a 24 h TTL and is purged lazily on API requests (no scheduled cron in v1 — expiry is not guaranteed auto-deletion until a scheduler exists) |
| RRN / UPI ref | 12-digit UPI reference number in narrations & GPay statement |
| VPA | UPI ID like `name@okhdfcbank` |
| Bank hint (GPay) | Per-row line saying which linked bank account/card the payment used (`Paid by HDFC Bank 7679`, `Paid to Bank of India 0785`, or a RuPay credit card) |
| Match group | Unit of reconciliation: one or more txns from both sides with a type, status, rule, evidence |
| Open item | Unmatched (or ambiguous) transaction with a reason code |
| Fee finding | Detected bank charge (fee, GST, penalty, etc.) |
| Subscription finding | Detected recurring UPI debit (same merchant, ~monthly cadence, 2+ occurrences) with estimated monthly/yearly cost |
| Ruleset version | Version string recorded with every run (`RULES.md §2`) |
| Lineage | `transaction.import_row_id` → `import_rows.row_index/cells_json` (original source row) |
| Privacy Receipt | Per-upload summary generated from actual DB state: rows read, what was stored, what was discarded |

---

## 4. User journeys

### J1 — First visit / Private Session (default)
1. Landing page: value proposition, "No bank login. No OTP. Files processed in memory; raw files never stored."
2. User clicks **Analyze privately** → `POST /api/session/private` (cookie + CSRF token; TTL default 24h).
3. Consent notice (versioned, plain English) must be acknowledged before first upload (`consent_version` sent with upload).
4. Upload bank statement → preview; upload GPay statement → preview.
5. User fixes flagged rows, confirms each document.
6. Run reconciliation → review suggested groups, open items by reason, fees, categories.
7. Privacy Receipt shown after each upload; "What we store" page always accessible.

### J2 — Optional account (deferred from v1; Private Session only in v1)
- Register (email + password, argon2id) either fresh or as an upgrade of the current Private Session (same owner, data kept, expiry cleared).
- Login/logout; history of runs; saved category rules; exports.
- Account data retention default: documents auto-purge 30 days after upload unless deleted sooner; account + saved rules remain until account deletion.

### J3 — Bank statement upload & fix (HDFC Excel example)
1. Choose file, kind = `bank_statement`, provider = `auto` (detects HDFC) or explicit.
2. App extracts table header by column semantics (not fixed row), skips preamble/mask/footer rows, normalizes 123 rows, validates balance chain.
3. Preview shows rows + a summary; rows with issues are flagged (e.g., unparsed amount, balance mismatch, duplicate).
4. User edits cells of flagged rows or marks row skipped; confirms.
5. Document status → `confirmed`; transactions usable in reconciliation.

### J4 — UPI statement upload (GPay PDF example)
1. Choose file, kind = `upi_report`, provider = `auto|gpay`, optional PDF password.
2. App extracts word-coordinate rows into blocks; parses date, detail (Paid to / Received from / Self transfer to), amount, UPI reference, linked-account hint, remark.
3. Preview flags rows with issues (unparsed block, missing ref, unknown bank hint).
4. Confirm.

### J5 — Reconciliation
1. Choose confirmed bank doc + confirmed UPI doc (+ window days, default 2) → Run.
2. Results:
   - **Auto groups:** `exact` (M1), `fee_adjusted` (M2), `refund` (M4), never-ambiguous auto cases.
   - **Suggested groups:** unique `likely` (M5), `batch` (M3), refund without ref.
   - **Open items** grouped by reason (O01–O10, fallback O99), with explanation and evidence.
   - **Fee findings** (F rules) with amount, GST expectation, recurrence, explanation.
3. User Accepts/Rejects suggested groups (audit logged). Rejected group members display as open items.
4. User changes categories inline; optional "always categorise this counterparty/pattern as X" creates a user rule.

### J6 — Dashboard
- Summary cards, charts (spend by category), groups + open items + fees tables.
- Export (XLSX/PDF report) **omitted from v1 per user decision**. When added: summary, group table, evidence quotes, open items, fees, category totals, ruleset/parser versions, privacy note.

### J7 — Deletion
- Delete single document (cascades rows/transactions and runs referencing it become stale → blocked while referenced or soft-invalidated; see §9.4).
- Delete all my data (owner data, keep account credentials if account) / Delete account (everything including credentials and sessions).
- Private Session auto-purges at expiry; user can end it sooner (logout).

---

## 5. Canonical schemas & data model

### 5.1 Canonical normalized transaction (`NormTxn`)

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | DB id |
| `owner_id` | uuid | tenancy scope |
| `document_id` | uuid | source document |
| `import_row_id` | uuid | lineage to source row |
| `source_side` | `bank \| upi` | derived from document kind |
| `txn_date` | date | IST calendar date; used for matching |
| `txn_time` | time? | only when source has it (GPay has time) |
| `direction` | `debit \| credit` | never signed amounts |
| `amount_paise` | int > 0 | `BIGINT` in DB |
| `balance_after_paise` | int? | bank statements only; used in V04/V05 |
| `narration_raw` | text | original narration/line (may contain masked chars) |
| `channel` | enum | `UPI, NEFT, IMPS, RTGS, POS, ATM, CARD, ACH, BILLPAY, CHARGE, INTEREST, CASH, OTHER` |
| `ref_id` | text? | RRN/UTR where extractable |
| `ref_quality` | `full \| partial \| masked \| none` | full = usable for M1 |
| `vpa` | text? | VPA where extractable/unmasked |
| `counterparty` | text? | normalized display name (trimmed; no bank/legal suffix removal in raw field) |
| `remarks` | text? | narration trailing remark / GPay remark |
| `linked_account_hint` | text? | UPI side: canonical hint `bank:<slug>:<last4>` (e.g. `bank:hdfc:7679`, `bank:bank_of_india:0785`), card `card:<slug>` (e.g. `card:sbi`), `unknown` when a hint was present but unrecognised, `null` when absent |
| `app_status` | `success \| failed \| pending`? | UPI side only (GPay statements usually only contain successes) |
| `txn_type` | `payment \| refund \| self_transfer \| other` | from narration/hints |
| `is_fee` | bool | set by F rules / confirm |
| `fee_type` | text? | catalog key when `is_fee` |
| `category_id` | text? | system category id |
| `category_source` | `rule \| user`? | user overrides sticky |
| `category_rule` | text? | evidence of categorisation: descriptive system evidence like `C-0007 (shopping: flipkart)`, user rule `U-<id>`, `USER-OVERRIDE`, or explicit constants such as `FEE-PRECEDENCE`, `REFUND-TYPE`, `REFUND-TOKEN`, `CHANNEL-CASH`, `UPI-P2P-DEFAULT`, `FALLBACK-OTHER` |
| `created_at` | timestamptz | |

### 5.2 Import row (preview/fix + lineage)
`import_rows(id, owner_id, document_id, row_index, cells_json, status in {ok, flagged, fixed, skipped}, checks_json, created_at)`
- `cells_json`: raw extracted cells keyed by canonical/raw headers (strings only).
- `checks_json`: list of `{rule_id, severity: error|warn, message, fields[]}`.
- Editing a row updates `cells_json`, re-runs normalize+validate for that row, sets `status=fixed` (or back to `ok` if clean), and updates the linked `transactions` row.

### 5.3 Document
`documents(id, owner_id, kind in {bank_statement, upi_report}, provider, period_start, period_end, account_masked, account_hmac, file_hmac, opening_balance_paise?, closing_balance_paise?, status in {parsed, needs_review, confirmed}, row_count, parser_id, parser_version, ruleset_version, created_at, expires_at)`

- `account_masked`: last 4 digits (or masked token from GPay hint) for display and linked-account matching.
- `account_hmac`: HMAC-SHA256 of full account number with server secret; only used to match linked hints and dedupe; never displayed.
- `file_hmac`: HMAC of original bytes for duplicate-upload warning (not for identity).
- `period_start/end`: from statement metadata or min/max txn date.
- `status`: `parsed` → `needs_review` (any flagged row) → `confirmed` (user confirms; flagged rows fixed or skipped).

### 5.4 Reconciliation run, groups, evidence
- `reconciliation_runs(id, owner_id, bank_document_id, upi_document_id, window_days, refund_window_days, ruleset_version, stats_json, created_at)`
- `match_groups(id, owner_id, run_id, type in {exact, fee_adjusted, batch, refund, likely, open}, rule_id?, rule_version?, status in {auto, suggested, accepted, rejected}, reason_code?, score?, explanation, calc_json, sort_order, created_at, decided_at?)`
- `group_members(id, owner_id, group_id, transaction_id, side in {bank, upi}, role in {primary, member, counterpart})`
- `evidence(id, owner_id, group_id, transaction_id, side, quote, rule_explanation, calculation_json)`
- `fee_findings(id, owner_id, run_id, transaction_id, fee_type, rule_id?, detected_amount_paise, expected_gst_paise?, linked_transaction_id?, status in {confirmed, suspected}, explanation, sort_order)`
- `stats_json`: counts by type/status/reason, totals, ruleset version, category totals.

### 5.5 Other tables
- `owners(id, kind in {private, account}, expires_at?, created_at)`
- `users(id, owner_id unique, email lowercase unique, password_hash, created_at, updated_at)`
- `sessions(token_hash pk, owner_id, created_at, expires_at, last_seen_at, csrf_secret)`
- `consents(id, owner_id, policy_version, purpose, granted_at, withdrawn_at?)`
- `user_category_rules(id, owner_id, field in {counterparty, vpa, narration}, pattern, category_id, priority, created_at)`
- `audit_events(id, owner_id, action, entity_type, entity_id, detail_json, created_at)`

---

## 6. Functional requirements

### 6.1 Sessions & accounts
- **FR-01** `POST /api/session/private` creates an anonymous owner + session cookie (`HttpOnly`, `Secure` in prod, `SameSite=Lax`) and returns a CSRF token; TTL default 24h (config).
- **FR-02** Optional account (deferred from v1; code exists but not exposed in v1 UI): register (email + password ≥ 10 chars, argon2id hash), login, logout; register from a Private Session upgrades that owner in place (data kept, `expires_at` cleared).
- **FR-03** All resources scoped by `owner_id`; foreign or expired IDs return `404`; mutations require `X-CSRF-Token`.
- **FR-04** Private owners past `expires_at` are purged (lazy purge at request start + `DELETE` cascade) before any other work.

### 6.2 Upload & processing
- **FR-10** `POST /api/documents` accepts multipart `file`, `kind`, `provider` (`auto|hdfc|gpay|generic`), optional `pdf_password`, required `consent_version` for first upload by that owner.
- **FR-11** Caps: file ≤ 10 MB, rows ≤ 5 000, PDF pages ≤ 200; reject with plain-language `422` otherwise.
- **FR-12** Raw bytes are never persisted; processing uses memory/temp files deleted in `finally`; DB stores only derived rows.
- **FR-13** HDFC Excel extraction: locate header row by semantic column names anywhere in any sheet; skip preamble, asterisk mask rows, footers ("--- End Of Statement ---"), notes; read `Date, Narration, Chq./Ref.No., Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance` or supported variants (single amount column + DR/CR marker, etc.).
- **FR-14** GPay PDF extraction: word-coordinate line reconstruction (`extract_words`), block anchored on date line, absorb following lines until next date; skip page headers/footers/summary; parse `Paid to / Received from / Self transfer to`, `₹` amount, `UPI reference number:`, `Paid by <bank> <last4>` / `Paid to <bank> <last4>`, optional `| Paid for … with UPI Circle` remark.
- **FR-15** Generic fallback: CSV/XLSX/PDF-text with manual column mapping UI stored as a layout template keyed by header signature (per owner).
- **FR-16** Provider adapters are separate modules with `parser_id`/`parser_version`; unsupported layouts produce a clear error, never a crash or silent misparse.
- **FR-17** Every parsed row links to an `import_rows` entry; row-level failures flag the row and continue.

### 6.3 Preview & fix
- **FR-20** `GET /api/documents/{id}/rows` returns rows with status and checks; UI groups flagged rows first.
- **FR-21** `PATCH /api/documents/{id}/rows/{row_id}` edits allowed fields (date, direction, amount, narration/ref/counterparty/remarks, linked hint) and revalidates; skipped rows excluded from transactions.
- **FR-22** `POST /api/documents/{id}/confirm` requires zero unresolved `error`-severity checks; sets `confirmed`.
- **FR-23** Confirm/fix actions are audit-logged.

### 6.4 Validation
- **FR-30** Normalization & validation rules N01–N11, V01–V09 from `RULES.md` are applied in-process; results shown per row with rule IDs.
- **FR-31** Balance chain check: `prev_balance − debit + credit = balance`; mismatches flag the offending row(s) with expected vs actual.
- **FR-32** Duplicate detection within a document (same date, direction, amount, narration); flags duplicates (not auto-deleted).

### 6.5 Reconciliation
- **FR-40** `POST /api/reconciliations` requires two confirmed documents (one `bank_statement`, one `upi_report`) for the same owner; parameters `window_days` (default 2, range 0–7).
- **FR-41** Engine runs passes in fixed order: pre-partition → M1 → M2 → M4 → M5 → M4 (re-check) → M3 → open-item classification O01–O10 (+O99 fallback) (`RULES.md §4–5`).
- **FR-42** Only `auto` groups are treated as settled; `suggested` require Accept/Reject by the user; `open` items never disappear silently.
- **FR-43** Every group and open item has ≥ 1 `evidence` row quoting the original narration/cell and rule explanation; fee-adjusted/batch groups include arithmetic.
- **FR-44** Run persists `ruleset_version`, counts (`stats_json`), and can be re-fetched by id. Re-running creates a new run; previous runs remain until retention.
- **FR-45** `POST /api/groups/{id}/decision` accepts `accept|reject` on suggested groups only; decision is audit-logged; rejected suggestions' members display as open items in that run.
- **FR-46** Unmatched GPay rows tied to another linked account/card (`linked_account_hint` ≠ reconciled bank account) are excluded from matching and surfaced as `other_linked_account` (O03).

### 6.6 Fee detection
- **FR-50** Fee rules F01–F11 detect bank charges on the bank side (anchored keyword/context, channel, debit, recurrence) and create `fee_findings` with explanation and evidence.
- **FR-51** GST on fees is expected at 18% (`ROUND_HALF_UP` to paise); explicit GST lines are paired to their fee; unpaired/suspicious charges become `suspected` for user confirmation.
- **FR-52** Fee transactions get `category_id = bank_fees` deterministically and are shown as findings, not as unexplained open items.

### 6.7 Categories
- **FR-60** System taxonomy (17 categories, `RULES.md §7`) + deterministic keyword rules + user overrides + optional saved user rules; precedence per `RULES.md §7.3`.
- **FR-61** `PATCH /api/transactions/{id}/category` sets `category_source=user`; optional `save_rule` creates a user keyword rule. Re-runs/recategorisation never overwrite user-set categories (`USER-OVERRIDE` stays sticky).
- **FR-62** Creating or deleting a user keyword rule re-applies the current rules to existing transactions immediately; non-overridden matching payments are recategorised right away, and the latest run's dashboard category totals are recomputed so the Dashboard reflects current categories without a new reconciliation run.
- **FR-63** Every categorised transaction stores its evidence in `category_rule` (descriptive system rule like `C-0007 (shopping: flipkart)`, user rule `U-<id>`, `USER-OVERRIDE`, or constants such as `FEE-PRECEDENCE`/`REFUND-TOKEN`) and can show the rule/keyword that assigned it.

### 6.8 Dashboard, export, privacy
- **FR-70** Dashboard shows: matched/unmatched counts, open items by reason, fees total & findings, spend by category, subscriptions count + monthly/yearly cost, and run metadata (ruleset/parser versions, window, documents).
- **FR-71** Exports: **omitted from v1** per user decision. When re-added: XLSX (sheets: Summary, Match Groups, Open Items, Fees, Subscriptions, Transactions, Evidence) and PDF (summary + evidence appendix + methodology/privacy note); generated from stored run data only.
- **FR-72** Privacy Receipt per upload: read rows count, stored counts (documents/rows/transactions), discarded raw file notice + timestamp, masked account display, retention expiry.
- **FR-73** What-we-store summary (`GET /api/privacy/summary`), delete-all (`POST /api/privacy/delete-all`), document delete, account delete; audit logged.
- **FR-74** Public pages: `/privacy` notice (versioned), `/security` (controls + disclosure), `/.well-known/security.txt`.

### 6.9 Subscription detection
- **FR-75** Subscription rules S01–S09 detect recurring UPI debits on the UPI side (anchored keyword/context, side=upi, direction=debit, app_status not failed/pending, not refund) and create `subscription_findings` with explanation and evidence.
- **FR-76** A subscription requires ≥ 2 occurrences of the same merchant within ~30-day intervals (±7 days tolerance) and similar amount (±₹5 tolerance default, configurable per rule); the engine chains qualifying rows and reports occurrence count, first/last date, avg gap, avg amount, monthly estimate, and annual estimate.
- **FR-77** Subscription transactions are not blocked from matching/categorisation; they appear as suspected findings for user review in the Reconcile "Subscriptions" tab and Dashboard "Hidden subscriptions" stat card + section.

---

## 7. UI screens (mobile-first)

| # | Screen | Key elements | States |
|---|---|---|---|
| 1 | Landing | Headline "Your bank and UPI statements, matched.", hero image/PreviewCard, 3-step "How it works", trust strip (No bank login, File never stored, Evidence on every match), CTA **Analyze privately**, GitHub issues contact link, footer copyright "Made by Raj G man". | — |
| 2 | Consent & Upload | Plain-language consent checkbox (versioned), single self-contained upload area (Bank statement / UPI statement), drag & drop / file picker, PDF password shown only when PDF selected, consent label with "Read the privacy notice" button, h-12 "Upload and preview" submit button; provider auto-detected ('auto'), no provider selector; privacy receipt after each upload. | uploading / parsing / error (plain language) / success |
| 3 | Row preview & fix | Summary header (rows, flagged count, period, account ••••last4, balance-chain status); table (mobile cards) with flagged first; inline edit for flagged rows; Skip row action; Confirm disabled while errors remain; collapsible `<details>` run details with arithmetic. | parsed / needs_review / confirmed |
| 4 | Reconciliation setup & results | Two document selectors + window; summary cards (auto, suggested, open, fees, subscriptions); tabs/segments: Exact, Suggested, Open by reason, Fees, Subscriptions; group cards with members, amounts, evidence drawer (source lines + rule + calc); subscription cards (merchant, mo/yr cost, occurrences, dates); Accept/Reject | no docs / running / completed / error |
| 5 | Dashboard | **Max five summary cards:** Matched, Please check, Not matched, Bank charges, Subscriptions (amounts in Indian number format); doughnut spend-by-category with data-table alternative below; fee findings section; hidden subscriptions section (merchant, mo/yr cost, occurrences, dates); collapsible run details (`<details>`) showing total and each finding; empty state shows "Upload your first statement" CTA when no data. | — |
| 6 | Categories | List transactions, change category inline, "Always do this" toggle, category rule management; tabular-nums on amounts. | — |
| 7 | Export | **omitted from v1** per user decision. Future: Download XLSX / PDF; report contents preview; note about evidence appendix. | generating / ready |
| 8 | Privacy centre | What we store (live counts: documents/rows/transactions, retention expiry), receipts, delete document, delete all, delete account; trust pages (/privacy, /security, /terms) accessible outside session gate; footer includes "Made by Raj G man", Privacy/Security/Terms links; activity log view available under account. | — |
| 9 | Terms of use | Plain-language terms v2026-12-27, versioned; skips session gate; accessible from footer. | — |

Accessibility: labels on inputs, focus rings, colour contrast, no colour-only status (icons + text), tables become stacked cards on small screens. Charts have text alternatives (tables). No third-party scripts or fonts.

---

## 8. API contracts (v1)

Common: same-origin `/api`, JSON; cookie session; `X-CSRF-Token` required for `POST/PATCH/DELETE`; errors `{error: {code, message, details?}}`; owner-scoped.

### 8.1 Sessions/auth
- `POST /api/session/private` → `201 {mode:"private", expires_at, csrf_token}` (sets cookie)
- `POST /api/auth/register {email, password}` → `201 {mode:"account", user:{email}, csrf_token}` (upgrades current private owner if present)
- `POST /api/auth/login {email, password}` → `200 {mode:"account", user, csrf_token}`
- `POST /api/auth/logout` → `204`
- `GET /api/auth/me` → `{mode, expires_at?, user?, csrf_token}`

### 8.2 Documents
- `POST /api/documents` (multipart: `file`, `kind`, `provider`, `pdf_password?`, `consent_version`) → `201` document + `rows` + `issues_summary` + `privacy_receipt`
- `GET /api/documents/{id}` → document + issues summary
- `GET /api/documents/{id}/rows?status=flagged|all` → rows
- `PATCH /api/documents/{id}/rows/{row_id}` `{cells?, status?}` → updated row + updated checks
- `POST /api/documents/{id}/confirm` → confirmed document (or `409` if error checks remain)
- `DELETE /api/documents/{id}` → `204` (blocked with `409` if referenced by a run, unless `?force=true` which deletes runs too)

### 8.3 Reconciliation
- `POST /api/reconciliations {bank_document_id, upi_document_id, window_days?}` → run summary
- `GET /api/reconciliations` → list (owner)
- `GET /api/reconciliations/{id}` → run + stats + fee findings + group counts
- `GET /api/reconciliations/{id}/groups?type=&status=&reason=` → groups with members + evidence
- `POST /api/groups/{id}/decision {decision: "accept"|"reject"}` → updated group

### 8.4 Categories
- `GET /api/categories` → system taxonomy + category definitions + user rules + category summary
- `GET /api/transactions` → owner-scoped transactions (`{count, transactions}`), ordered newest first, for the Categories screen
- `PATCH /api/transactions/{id}/category {category_id, save_rule?: {field, pattern}}` → updated txn/category summary + optional saved rule
- `POST /api/category-rules {field, pattern, category_id, priority?}` → rule
- `GET /api/category-rules`, `DELETE /api/category-rules/{id}`

### 8.5 Export, privacy, audit
- `GET /api/reconciliations/{id}/export?format=xlsx|pdf` → file stream — **omitted from v1 per user decision**
- `GET /api/privacy/summary` → counts, documents + expiry, retention settings, subprocessors/region
- `POST /api/privacy/delete-all` → deletes documents/transactions/runs/rules (keeps account + consent log) and returns counts
- `DELETE /api/account {password}` → deletes everything incl. account/sessions
- `GET /api/audit?limit=` → audit events (owner)
- `GET /api/health` → `{status:"ok", version, ruleset_version}`

---

## 9. Errors, flags & states

### 9.1 Row checks (non-blocking `warn`, blocking `error`)
Each check is `RowCheck(row_index, rule_id, code, severity, message, fields=())`:
`rule_id` is the stable catalog ID (`N01`–`N11`, `V01`–`V09`), `code` is a semantic machine code, `severity` is `warn` or `error`, `message` is user-facing plain language, and `fields` lists affected cell names. `row_index` is 0-based within the document; answer keys and API row refs use 1-based ordinals.

Any row with at least one check gets `status=flagged`; rows with an error cannot be confirmed until fixed or skipped (warn-only rows remain flagged for review and may be confirmed). Checks are merged from row parsers and document validators (`V01`–`V09`) without mutating frozen rows. Catalog codes implemented in Phase 1:

- Normalization (`N`): `N01/unparsed_date` (error), `N02/unparsed_amount` (error; includes zero/negative-column amounts), `N03/missing_direction` (error; missing/ambiguous direction, i.e. neither side populated or no marker/sign), `N06/ref_masked` (warn), `N06/ref_missing` (warn), `N10/unknown_bank_hint` (warn).
- Validation (`V`): `V01/required_fields` (error), `V02/date_sanity` (warn), `V03/duplicate_row` (warn on later duplicate rows), `V04/balance_mismatch` (error), `V05/opening_balance_missing` or `V05/balance_unavailable` (warn), `V06/date_out_of_order` (warn), `V07/conflicting_direction` (error; both withdrawal and deposit populated), `V08` file-level caps (`file_too_large`, `too_many_rows`, etc. — see §9.2), `V09/totals_mismatch` (warn at run setup).
Channel (`N04`), tokenization (`N05`), VPA (`N07`), party (`N08`), app status (`N09`) and fee candidate (`N11`) are stored on the normalized transaction or metadata rather than emitted as `RowCheck`s.

Examples: `V04` on that row is error; `V05` opening missing and `V06` out-of-order are warns; `V03` duplicate warn; `N06` masked/missing ref warn; `N10` unknown hint warn; `V07` conflicting direction error. User fixes flagged rows to make them `ok` or marks `skipped`; confirm requires final zero error rows.

### 9.2 File-level errors (422, no partial persist)
`file_too_large`, `too_many_rows`, `unsupported_file_type`, `pdf_password_required`, `pdf_password_invalid`, `no_transactions_found`, `header_not_found`, `not_a_statement`, `provider_mismatch`, `parse_failed`.

### 9.3 Analysis/category errors
- `422`: `document_not_confirmed`, `document_kind_mismatch`, `invalid_window`, `run_incomplete`, `invalid_filter`, `invalid_decision`, `invalid_category`, `invalid_rule`; `period_no_overlap` is a warning.
- `409`: `invalid_group_state` (decision only on `suggested` groups).
- `404`: `not_found` for run/group/rule/transaction not owned or absent.
- `window_days` defaults to `settings.match_window_days` and must be 0–7; `rule priority` must be -100..100; rule pattern 1–255 chars; rule field in `counterparty|narration|vpa`.
- `GET /api/reconciliations/{id}` response includes `subscription_findings[]` alongside `fee_findings[]`.

### 9.4 Deletion semantics
Document referenced by a run: `409 document_in_use` unless `force=true` (removes referencing runs/groups/evidence/fees/subscriptions). Delete-all removes documents, transactions, runs, rules, subscription findings. Delete-account (deferred from v1): removes user/sessions/consents plus everything in delete-all.

Deletion-log policy: on account deletion, remove **all** financial content — documents, import rows, transactions, categories and rules. Keep only a tiny, content-free record: “an account was deleted on this date” — no email, no amounts, no names. Purge that minimal log after 12 months. Honest wording: “All your financial data is deleted. We keep a minimal log that a deletion happened, for one year.” (see `TRUST_PRIVACY.md §5.3`)

---

## 10. Synthetic data specification (CI + golden tests)

`tools/synth` (Phase 1) is a seeded deterministic generator emitting for each scenario: HDFC-style Excel/CSV (`.xls`, `.xlsx`, `.csv`), a structured GPay-shaped table in Phase 1 (`upi.json` + `upi.csv`; GPay PDF/HTML layout variants arrive in Phase 3b), and `answer_key.json` with expected checks/groups/open items/fees/categories. DIFF-safe JSON is sorted and `.xlsx` archives have fixed timestamps so `--all` output is byte-identical across runs. No real customer data is ever committed.

Phase 1 fixture locations: scenario golden tests generate all 21 scenarios into temporary directories (`backend/tests/golden/`); the 12 layout-variation fixtures are committed under `backend/tests/fixtures/layouts/<variant>/` with `bank.xls`/`bank.xlsx`/`bank.csv` (multi-sheet: xlsx + CSV) and `expected.json` (0-based `row_index` and ISO `txn_date`; only keys present in expected are compared).

### 10.1 Scenarios (`scenario id → expectation`)
| Scenario | Covers |
|---|---|
| `happy_exact_ref` | Same RRN both sides, same-day, exact amount → M1 exact |
| `late_settlement_1d`, `late_settlement_2d` | Bank date +1/+2 days → still M1 (within window) |
| `refund_pair` | GPay refund ↔ bank credit linked to original debit → M4 refund |
| `failed_in_app` | GPay failed row, no bank row → O01 open (not a mismatch) |
| `pending_in_app` | GPay pending → O02 open |
| `other_linked_account` | GPay paid/received via another linked account/card → O03 open, excluded from matching |
| `fee_adjusted_match` | Full ref or unique evidence, bank amount = app amount − fee − GST with exact paise arithmetic → M2 `fee_adjusted` (`auto` with full ref, else `suggested`) |
| `fee_sms_gst` | HDFC `SMS ALERT CHRG` + `GST` pair → F01/F10 finding, 18% expected |
| `fee_min_balance` | `AMB CHRG`/`MIN BAL` penalty → F02 |
| `fee_debit_card_annual` | Annual card fee + GST → F03 |
| `fee_suspected_unknown` | Charge-like debit not in catalog → F11 suspected |
| `truncated_narration` | HDFC narration truncated (100-char style) → M1 via ref or M5 via counterparty |
| `ambiguous_same_amount` | Two identical-amount txns same day, different parties → both O08 ambiguous, never auto |
| `batch_settlement` | One bank credit covering N app payments minus fees → M3 suggested (merchant precursor) |
| `duplicate_bank_row` | Duplicate row → V03 warn, one skipped by user |
| `broken_balance_row` | Corrupted balance → V04 error, user fixes |
| `wrapped_pdf_narration` | GPay multi-line remark/UPI Circle → parsed correctly |
| `password_pdf` | Encrypted GPay statement → password prompt path; Phase 1 fixture has `upi.json` meta `{"encrypted": true, "requires_password": true}` and empty rows, answer key `expected_error: {"stage": "upi_extract", "code": "pdf_password_required"}` (PDF writer/parser is Phase 3b) |
| `mixed_channels_bank` | NEFT/IMPS/POS/ACH/BILLPAY rows → O05 open (not UPI, not fee) |
| `gst_rounding` | Odd fee amounts → 18% half-up paise rounding tests |

### 10.2 Layout variations (tolerance tests)
Column renames (`Withdrawal Amt.` / `Debit` / `Amount`), reordered columns, extra preamble/footer rows, single amount column with `DR/CR` suffix or sign, slash vs hyphen narrations, `DD/MM/YY` / `DD-MM-YYYY` / `DD Mon YYYY` dates, Excel serial dates, Indian comma amounts, multi-sheet workbooks, multi-page PDFs with repeated headers, remark wraps, masked refs/VPA.

### 10.3 Answer-key contract
`answer_key.json` lists `{scenario, seed, ruleset_version, bank: {parser_id, parser_version, row_count, checks: [{row, rule_id, code, severity}]}, upi: {...}, skip_rows: [{side, row}], groups: [{type, rule_id, status, bank_row, upi_row|upi_rows, amount_paise, ...}], open_items: [{row, side, reason_code}], fees: [{bank_row, gst_bank_row?, rule_id, fee_type, fee_paise, gst_paise?, status}], categories: {"bank:1": category, "upi:1": category}, expected_error: {stage, code} | null}`. Row refs in answer keys are 1-based ordinals per side (backend `row_index` is 0-based); `upi_row`/`gst_bank_row` may be `null`. `expected_error` is non-null only for `password_pdf` in Phase 1. CI asserts exact check/type/rule-ID/reason matches against the pipeline; metric = 100% on unambiguous scenarios, zero forced matches.

---

## 11. Acceptance criteria

### 11.1 Real-sample local acceptance (Phase 3, developer machine only, not committed)
Using the provided November 2026 HDFC `.xls` (123 rows) and GPay PDF (125 txns, 13 pages), expectations from manual analysis:
- HDFC parses 123 rows: 114 UPI debit, 1 UPI credit, 4 NEFT (3 CR/1 DR), 1 IMPS CR, 1 POS DR, 1 ACH DR, 1 IB BILLPAY DR; balance chain 0 mismatches.
- GPay parses 125 txns: 116 paid, 8 received, 1 self-transfer; linked hints: 112 from reconciled HDFC account (111 paid + 1 self-transfer), 8 receipts to another linked account, 2 paid from another linked bank account, 3 paid from a card.
- With the **unmasked original HDFC file**: 112 exact-ref matches (M1 exact), same date, exact amount; 0 GPay-internal leftover.
- With the **masked shared copy** (VPA/narration partially masked but full 12-digit RRNs intact on both sides): same 112 pairs surface via M1 exact; M5 likely would apply only if the bank refs themselves were masked.
- Open items: 2 bank-only UPI debits (₹959, ₹95 on 10 Nov) → O10; 1 bank-only UPI credit (₹144.25 on 13 Nov) → O10; 8 non-UPI bank rows → O05; 13 GPay external rows → O03.
- Fee findings: 0 in this month (no bank charges present); fee detection is proven by synthetic scenarios.

### 11.2 Synthetic golden acceptance
All scenarios in §10 pass exact expectations; layout variations pass; property tests for money and balance chain pass; no engine output contains floats.

### 11.3 Product acceptance
A user can complete J1 end-to-end on mobile viewport; suggested items require explicit decision; every group/open item/fee shows evidence; delete-all removes derived data; privacy receipt counts match DB.

---

## 12. Non-functional requirements

| Area | Requirement |
|---|---|
| Privacy | Raw files never stored; derived data only; owner-scoped; private sessions purge ≤ TTL; account documents default expire 30 days |
| Security | Argon2id, CSRF, secure cookies, strict headers/CSP, upload hardening, no PII in logs, pinned deps + audit (`TRUST_PRIVACY.md`) |
| Performance | ≤ 5 000 rows processed in ≤ 5 s on free tier (target); upload cap 10 MB; PDF ≤ 200 pages |
| Determinism | Same inputs + ruleset/parser versions → identical results; no AI in money path; no wall-clock/randomness in rules |
| Reliability | Row-level tolerance; request transaction rollback on file-level failure; lazy purge idempotent |
| Portability | SQLite locally, Postgres CI/prod; Docker single service; no vendor-specific storage; `json` columns portable |
| Accessibility/UX | Mobile-first, labelled controls, no colour-only status, plain-language errors & explanations |
| Compatibility | Latest Chrome/Firefox/Safari/Edge mobile & desktop; no IE |
| Maintainability | Typed Python (mypy on analysis), typed TS, rule IDs stable, docs updated with rules |

---

## 13. Backlog (post-v1)

Manual linking of arbitrary rows; HDFC PDF + GPay PDF hardening (in Phase 3b); additional bank/app adapters; AI layout helper (headers + masked skeleton, user-confirmed); TOTP 2FA; email verification/password reset via HTTPS email API; merchant batch settlement workflows; multi-account netting; client-side/WASM processing research; data retention user settings; import history for UPI apps beyond GPay (PhonePe/Paytm).

---

## 14. Assumptions & open questions

- Product name, domain, pricing and grievance contact details are TBD (`MEMORY.md §7`).
- Real GPay PDF layout may change; parser is structure-tolerant and isolated in Phase 3b; fixtures derived from the sample shape + synthetic variants.
- No real customer data in CI; real sample files stay in gitignored `sample/` on the developer's machine only.
- Render Free sleeps after idle and blocks SMTP; accepted for prototype (no email flows in v1).
- Residency: MVP data in Singapore (Render + Neon); India-residency swap (Cloud Run Mumbai + Supabase Mumbai) is a deployment change, not a code change.
