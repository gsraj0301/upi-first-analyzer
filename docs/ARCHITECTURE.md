# Architecture

**Project:** UPI-First Finance Analyzer (working title)
**Status:** Phase 0 baseline — decisions locked 2026-12-26
**Companion docs:** `SPEC.md` (what it does), `RULES.md` (deterministic rules), `TRUST_PRIVACY.md` (privacy & security), `PHASE.md` (delivery plan), `MEMORY.md` (conversation context & decision log)

---

## 1. Purpose

A mobile-friendly web app where an individual uploads their **bank statement** (HDFC Excel, later PDF) and their **UPI app statement** (Google Pay PDF), the app extracts and validates both, reconciles them, detects bank fees/charges, detects hidden recurring subscriptions, categorises spending, and explains every match and mismatch in plain language with evidence (original statement line + rule used).

**v1 target user:** individuals reconciling their own savings/salary account against Google Pay.
**Money logic is deterministic, testable code. AI never calculates, matches, or confirms anything.**

---

## 2. Guiding principles

1. **Evidence first** — every match group, open item, fee finding and category shows the source line(s) and the rule ID/version that produced it.
2. **Never force a match** — ambiguity goes to human review as `suggested` or `open`; only unambiguous rules produce `auto`.
3. **Deterministic money** — integer paise everywhere; dates are IST calendar dates; no floats in any money path.
4. **Minimise data** — raw files are streamed through parsers in memory and never stored; only derived normalized rows are persisted.
5. **Private by default** — a no-signup Private Session is the default flow; an account is optional and only used to keep history.
6. **Portable deployment** — one Docker image, Postgres via URL, runs on Render Free + Neon Free today, movable to Cloud Run Mumbai + Supabase Mumbai without code changes.
7. **No overfitting** — no parser is written for one file; parsers are layout-tolerant and provider adapters are pluggable.
8. **No bank access** — no netbanking login, PIN, OTP, account linking, or payment initiation. File upload only.

---

## 3. High-level architecture

```
                    ┌────────────────────────────────────────────┐
                    │ Browser (mobile-first SPA)                 │
                    │ React + TypeScript + Tailwind + Chart.js   │
                    └──────────────────┬─────────────────────────┘
                                       │ HTTPS (same-origin), JSON + multipart
                                       ▼
                    ┌────────────────────────────────────────────┐
                    │ API layer — FastAPI                        │
                    │ auth/session, CSRF, rate limits, scoping   │
                    └───────┬───────────────────────┬────────────┘
                            │                       │
                            ▼                       ▼
              ┌────────────────────────┐   ┌──────────────────────────┐
              │ Processing             │   │ Postgres DB (Neon)       │
              │ extract → map →        │   │ (Neon Free, Singapore;   │
              │ normalize → validate   │   │  SQLite for local dev)   │
              └───────┬────────────────┘   └────────────▲─────────────┘
                      │ normalized rows                 │
                      ▼                                 │
              ┌────────────────────────┐                │
              │ Analysis (pure)        │────────────────┘
              │ matching · fees ·      │  writes runs, groups,
              │ categories · open items│  evidence, fee findings
              └────────────────────────┘
                      ▲
                      │ (v2 only, dashed) headers + masked skeleton only,
                      │ user confirms mapping; never money logic
              ┌───────┴────────────────┐
              │ AI layout helper (v2)  │
              └────────────────────────┘
```

- **Processing** turns an uploaded file into validated canonical rows with lineage back to the file's row/cell.
- **Analysis** is a pure library over canonical records (no DB, no HTTP, no AI) that returns reconciliation groups and evidence. The service layer persists the result.
- The raw file is discarded before analysis begins; analysis only sees normalized rows.

---

## 4. Components

### 4.1 Frontend (`frontend/`)
- React 18 + TypeScript + Vite 5 + Tailwind CSS 3 + Chart.js 4.
- Mobile-first screens (see `SPEC.md §7`): Landing, Consent & Upload, Row preview/fix, Reconciliation review queue, Dashboard, Categories, Privacy centre, trust pages (`/privacy`, `/security`, `/terms`, reachable without a session). Navbar on all pages (session links: Upload/Matches/Dashboard/Categories/Privacy centre; public links: Privacy/Security/Terms; mobile hamburger; LogoMark home button); Footer on all pages ("Made by Raj G man", Privacy/Security/Terms links, navigated via `onNavigate` callback).
- Talks only to same-origin `/api/*`; no third-party scripts, analytics or fonts on app pages (`TRUST_PRIVACY.md`).

### 4.2 API layer (`backend/app/api`, `app/services`)
- FastAPI app created in `app/main.py`; versioned under `/api`.
- Responsibilities: session/cookie handling, CSRF, request validation, owner scoping, rate limits, orchestrating processing + analysis, persistence, exports, deletion, audit.
- No business rule lives here: it calls processing/analysis modules.

### 4.3 Processing (`backend/app/processing`)
Stages, each with a narrow contract:
1. **Extract** — `extractors/` sniff and read the file into `ExtractedTable {headers, rows[], source_refs[]}`. Formats: `.xls` (xlrd), `.xlsx` (openpyxl), CSV, PDF text + word coordinates (pdfplumber). Password-protected PDFs are decrypted in memory only.
2. **Map** — `mapping/` turns provider table columns into canonical fields (provider templates by header signature, else user-confirmed mapping saved as a per-layout template).
3. **Normalize** — `normalizers/` convert dates, amounts → paise, direction, channel, narration → ref/RRN/VPA/counterparty/remarks, app status, linked-account hints (rules N01–N11 in `RULES.md`).
4. **Validate** — `validators/` run row-level and document-level checks (rules V01–V09: parseability, balance chain, duplicates, date order, totals). Rows get `ok | flagged`; blocking errors stop analysis until the user fixes or skips them.

`pandas` may be used for tabular plumbing inside extract/map only. It is never imported by the analysis package.

### 4.4 Analysis (`backend/app/analysis`)
Pure Python package, deterministic, no I/O. Submodules:
- `money.py` — paise parsing/formatting, GST 18% (`ROUND_HALF_UP` to paise), fee arithmetic.
- `matching/` — ordered rules M1–M5 and the pass pipeline.
- `open_items.py` — reason classification O01–O10, fallback O99, for anything unmatched.
- `fees.py` — fee catalog rules F01–F11, GST pairing, recurrence, explanations.
- `categories.py` — category taxonomy and rule C01+ resolution.
- `subscriptions.py` — subscription catalog rules S01–S09, recurring-cadence chain detection, monthly/yearly cost estimation.
- `engine.py` — `reconcile(bank_rows, upi_rows, config) -> ReconciliationResult`.

`ReconciliationResult` contains `groups[]` (type, status, rule_id, rule_version, reason_code, score, explanation, calc, members, evidence[]), `fee_findings[]`, `subscription_findings[]`, and `stats`. The service layer assigns database IDs before persisting; the engine never knows about IDs or the DB.

### 4.5 Persistence
- SQLAlchemy 2 (sync) + Alembic. SQLite for local dev/tests where possible; PostgreSQL for CI (service container) and production (Neon).
- Single tenancy boundary column: `owner_id` on every data row. An `owner` is either a Private Session principal or an account principal (`ARCHITECTURE §8`). Every query in services filters by the request's `owner_id`.
- `json` columns for cells/checks/calc/stats (portable JSON type, not DB-specific).

### 4.6 AI layout helper (v2 — not in v1)
Branches off Processing only. Input restricted to column headers and a masked column-shape skeleton (no rows, no amounts, no names, no narrations). Output is a proposed column mapping shown to the user for confirmation. It never runs on money logic, matching, fees or categories, and no AI provider is called in v1.

---

## 5. Data flows

### 5.1 Upload → preview
```
POST /api/documents (multipart file + kind + provider + consent_version [+ pdf_password])
  └─ size/type sniff → extract in memory → map columns → normalize rows → validate
      ├─ persist document, import_rows, normalized transactions (derived data only)
      ├─ raw file and decrypted bytes discarded at end of request (tmpfs temp path deleted in finally)
      └─ respond: document + rows + row issues + privacy receipt
User fixes flagged rows (PATCH row) or skips them → POST /documents/{id}/confirm
```

### 5.2 Reconciliation
```
POST /api/reconciliations {bank_document_id, upi_document_id, window_days?}
  └─ load confirmed canonical transactions for owner
  └─ analysis.engine.reconcile(...) pure
  └─ persist run + groups + members + evidence + fee findings + subscription findings (with ruleset_version)
  └─ respond summary + counts
```

### 5.3 Review & dashboard
- User sees exact/auto groups, suggested groups (Accept/Reject), open items grouped by reason, fee findings, subscription findings, category breakdown.
- Decisions are stored on `match_groups.status` and appended to `audit_events`; a rejected suggestion re-opens its members as open items for display without re-running rules.
- Category edits set `category_source = user`; optional "save rule" creates a `user_category_rules` row. Re-runs never overwrite user overrides.

### 5.4 Private Session vs account lifecycle
```
First visit → POST /api/session/private → owner(kind=private, expires_at=now+24h) + session cookie
  ├─ upload/analyze/review all work normally under owner_id
  ├─ lazy purge: any API request first deletes owners where kind=private and expires_at < now
   └─ optional: POST /api/auth/register with the same cookie → upgrades owner to account **(deferred from v1 UI; Private Session only in v1)**
        (user row attached, expires_at cleared, data kept), or creates a fresh account owner
Account login → owner(kind=account) + session cookie **(deferred from v1 UI)**; data retained per retention policy (default 30 days per document unless user deletes)
```

### 5.5 Export
**Omitted from v1** per user decision. When added: `GET /api/reconciliations/{id}/export?format=xlsx|pdf` builds the report on demand from stored results (summary, groups with evidence quotes, open items, fee findings, category totals, methodology/ruleset version). No new analysis is run at export time.

---

## 6. Determinism & reproducibility

- All money logic is pure, table-testable functions over frozen dataclasses / Pydantic models.
- Paise are `int`; DB columns are `BIGINT`; parsing goes `str → Decimal → int paise`; formatting is explicit `format_inr()`.
- Each stored document records `parser_id`, `parser_version`; each run records `ruleset_version`, `window_days`, and rule params. Evidence rows record `rule_id` and `rule_version`.
- Rule evaluation order and tie-breaking are fixed (`RULES.md §4`); no randomness, no wall-clock dependence inside rules.
- Golden tests compare engine output against synthetic answer keys; changing a rule requires bumping `ruleset_version` and updating fixtures.

---

## 7. Data model (logical)

Detailed column reference lives in `SPEC.md §5`. Core tables:

| Table | Purpose | Key columns |
|---|---|---|
| `owners` | Tenancy principal (private session or account) | `id`, `kind`, `expires_at` |
| `users` | Account credentials | `id`, `owner_id`, `email`, `password_hash` |
| `sessions` | Auth sessions | `token_hash`, `owner_id`, `expires_at`, `csrf_secret` |
| `consents` | Versioned DPDP consent | `owner_id`, `policy_version`, `purpose`, `granted_at`, `withdrawn_at` |
| `documents` | One uploaded statement | `owner_id`, `kind`, `provider`, `period_start/end`, `account_masked`, `account_hmac`, `file_hmac`, `status`, `parser_id`, `parser_version`, `ruleset_version` |
| `import_rows` | Lineage + preview/fix state | `document_id`, `row_index`, `cells_json`, `status`, `checks_json` |
| `transactions` | Canonical normalized rows | `document_id`, `import_row_id`, `txn_date`, `direction`, `amount_paise`, `balance_after_paise`, `narration_raw`, `channel`, `ref_id`, `ref_quality`, `vpa`, `counterparty`, `remarks`, `linked_account_hint`, `app_status`, `txn_type`, `category_id`, `category_source`, `category_rule`, `is_fee`, `fee_type` |
| `user_category_rules` | User keyword → category rules | `owner_id`, `field`, `pattern`, `category_id`, `priority` |
| `reconciliation_runs` | One analysis execution | `owner_id`, `bank_document_id`, `upi_document_id`, `window_days`, `refund_window_days`, `ruleset_version`, `stats_json` |
| `match_groups` | Result units (not pairs) | `run_id`, `type`, `rule_id`, `rule_version`, `status`, `reason_code`, `score`, `explanation`, `calc_json`, `sort_order` |
| `group_members` | Txn ↔ group | `group_id`, `transaction_id`, `side`, `role` |
| `evidence` | Quotes + rule explanations | `group_id`, `transaction_id`, `side`, `quote`, `rule_explanation`, `calculation_json` |
| `fee_findings` | Detected charges | `run_id`, `transaction_id`, `fee_type`, `rule_id`, `detected_amount_paise`, `expected_gst_paise`, `linked_transaction_id`, `status`, `explanation`, `sort_order` |
| `subscription_findings` | Detected recurring subscriptions | `run_id`, `transaction_id`, `subscription_type`, `rule_id`, `matched_pattern`, `occurrence_count`, `first_date`, `last_date`, `avg_gap_days`, `avg_amount_paise`, `total_paise`, `monthly_paise`, `annual_paise`, `member_transaction_ids`, `status`, `explanation`, `sort_order` |
| `audit_events` | User-visible action log | `owner_id`, `action`, `entity_type`, `entity_id`, `detail_json`, `created_at` |

No table stores raw uploaded files, full account numbers, emails inside narrations, or CSV/PDF bytes. `account_hmac` is a keyed hash (server secret) used only for account-matching hints; only last-4 (`account_masked`) is displayable.

---

## 8. API surface (overview)

All routes under `/api`, JSON unless noted. Mutating requests require the CSRF header; every resource is scoped by session owner, foreign IDs return `404`.

| Method & path | Purpose | Phase |
|---|---|---|
| `GET /api/health` | liveness + version | 0 |
| `POST /api/session/private` | create Private Session cookie + CSRF token | 2 |
| `POST /api/auth/register` / `login` / `logout` | optional account; register upgrades current private session | 2 |
| `GET /api/auth/me` | current owner kind, expiry, csrf token | 2 |
| `POST /api/documents` | upload + process file → preview rows | 2 |
| `GET /api/documents/{id}` / `rows` | document + rows + issues | 2 |
| `PATCH /api/documents/{id}/rows/{row_id}` | fix a flagged row | 2 |
| `POST /api/documents/{id}/confirm` | freeze document for analysis | 2 |
| `DELETE /api/documents/{id}` | delete document + derived rows | 2 |
| `POST /api/reconciliations` | run reconciliation on two confirmed docs | 3 |
| `GET /api/reconciliations` / `{id}` / `{id}/groups` | history / run summary + fees / groups + evidence | 3 |
| `POST /api/groups/{id}/decision` | accept/reject a suggested group | 3 |
| `GET /api/categories` | system taxonomy + user rules + category summary | 3 |
| `GET /api/transactions` | owner-scoped transaction list for category review | 3 |
| `PATCH /api/transactions/{id}/category` | user category override (+ optional save rule) | 3 |
| `POST/GET/DELETE /api/category-rules` | manage user keyword rules | 3 |
| `GET /api/reconciliations/{id}/export?format=xlsx\|pdf` | report export | **omitted from v1** |
| `GET /api/privacy/summary` / `POST /api/privacy/delete-all` | what-we-store + wipe | 2 |
| `DELETE /api/account` | delete account, owner data, sessions | 2/4 |
| `GET /api/audit` | user-visible audit log | 2 |

Full request/response contracts are in `SPEC.md §8`.

---

## 9. Technology stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | React 18, TypeScript 5, Vite 5, Tailwind CSS 3, Chart.js 4 | Node 18-compatible toolchain; SPA built to `frontend/dist` |
| API | Python 3.12, FastAPI, Pydantic v2, pydantic-settings, Uvicorn | sync SQLAlchemy; no async complexity in MVP |
| Processing | xlrd (`.xls`), openpyxl (`.xlsx`), Python `csv`, pdfplumber, pandas (plumbing only) | PDF text via word coordinates; no OCR in v1 |
| Analysis | Pure Python, RapidFuzz, stdlib `decimal`/`datetime` | No pandas, no DB, no network |
| DB | PostgreSQL (Neon Free Singapore), SQLite local dev | Alembic migrations; `psycopg` v3 driver |
| Tests & quality | pytest, hypothesis (property tests), httpx TestClient, ruff, mypy (analysis strict), ESLint, tsc | CI via GitHub Actions |
| Deploy | Docker multi-stage image, Render Free (web) + Neon Free (DB), both Singapore | Alternative: Cloud Run `asia-south1` + Supabase Free Mumbai |
| Tooling | Git/GitHub, `tools/synth` deterministic generator | `sample/` never committed |

---

## 10. Repository layout

```
docs/                      # this documentation set
backend/
  pyproject.toml
  alembic.ini
  alembic/                 # migrations (env.py wired to app settings/Base)
  app/
    main.py                # FastAPI app factory, health, static SPA mount
    core/                  # settings, security helpers, logging
    api/routes/            # health.py (Phase 0); auth, documents, ... later
    db/                    # Base, engine/session, dependencies
    models/                # SQLAlchemy models (Phase 1+)
    schemas/               # Pydantic canonical schemas (Phase 1+)
    services/              # orchestration, scoping, persistence (Phase 2+)
    processing/
      extractors/          # csv, xls, xlsx, pdf, generic
      mapping/             # provider templates + manual mapping
      normalizers/         # dates, money, narration, channel
      validators/          # V01–V09
    analysis/
      money.py             # paise, INR formatting, GST
      matching/            # M1–M5 + pass pipeline
      open_items.py        # O01–O10 (+O99)
      fees.py              # F01–F11
      subscriptions.py     # S01–S09 recurring-subscription detection
      categories.py        # taxonomy + C rules
      engine.py            # reconcile()
  tests/
    unit/ golden/ api/ fixtures/
frontend/
  package.json  vite.config.ts  tsconfig*.json  tailwind.config.js  postcss.config.js  eslint.config.js
  src/ (main.tsx, App.tsx, pages/, components/, lib/api.ts, index.css)
tools/
  synth/                   # deterministic synthetic statement + answer-key generator
.github/workflows/ci.yml
Dockerfile  docker-compose.yml  render.yaml  .gitignore
```

`sample/` (real statements, user-provided) is gitignored and exists only on the developer machine.

---

## 11. Deployment architecture

### 11.1 Local development
- Backend venv: `cd backend && python -m venv .venv && .venv/bin/pip install -e ".[dev]"`; run `uvicorn app.main:app --reload`.
- Default DB: `sqlite:///./dev.db` (auto for local); `docker compose up db` provides local Postgres if needed (`DATABASE_URL=postgresql+psycopg://...`).
- Frontend: `cd frontend && npm install && npm run dev` (Vite proxy `/api` → `http://localhost:8000`).

### 11.2 Production (Phase 4) — Render Free + Neon Free
```
Internet ──HTTPS──▶ Render Free web service (Singapore, Docker)
                       └─ container: FastAPI + built React at /app/static (single service)
                            └─ TLS ─▶ Neon Free Postgres (Singapore, aws-ap-southeast-1)
                                           pooled URL for app · direct URL for migrations
```
- `Dockerfile`: Node stage builds frontend; Python stage installs backend, copies `frontend/dist` to `/app/static`, runs `alembic upgrade head` then `uvicorn` on `$PORT`.
- Environment variables: `DATABASE_URL` (Neon pooled, `postgresql+psycopg://...?sslmode=require`), `MIGRATION_DATABASE_URL` (Neon direct, used by `alembic` in entrypoint), `ENVIRONMENT=production`, `STATIC_DIR=/app/static`, `APP_SECRET` (sessions/CSRF/HMAC), `PRIVATE_SESSION_TTL_HOURS=24`, `ACCOUNT_RETENTION_DAYS=30`.
- Render Blueprint (`render.yaml`): one free Docker web service, health check `/api/health`, secret env vars `sync: false`.
- Neon: separate dev/prod branches, pooled connection for runtime, direct for migrations.

### 11.3 Free-tier constraints designed around
| Constraint | Design response |
|---|---|
| Render Free sleeps after 15 min idle (~1 min cold start), 512 MB RAM, 750 hrs/mo | sync in-request processing; upload caps (10 MB / 5 000 rows); no persistent local disk; cold start accepted for prototype |
| Render Free blocks outbound SMTP ports | password auth in v1; no magic-link email; password reset via HTTPS email API later or admin-free flow |
| No persistent disk / random restarts | all state in Postgres; no in-memory jobs or session state |
| 5 GB/mo bandwidth, workspace suspension if exceeded without card | small file caps; no raw file downloads after upload; monitor usage |
| Neon Free: 1 GB storage, 100 CU-hr/project/mo, scale-to-zero 5 min | derived data only, 30-day retention purge; fine at individual scale |
| Neon nearest region is Singapore (no Mumbai) | acceptable latency for prototype; documented residency choice (TRUST_PRIVACY.md) |
| Cloud Run alternative | `asia-south1` Mumbai Tier-1 free allowance; needs billing card; same Docker image |

### 11.4 Alternative India-residency stack (switch if needed)
Cloud Run (`asia-south1`, Mumbai) running the same image + Supabase Free Mumbai Postgres; or upgrade paths (Fly.io Mumbai with card / Supabase Pro). No code changes required; only `DATABASE_URL` and deploy config.

---

## 12. Operational limits & failure behaviour

- **Caps:** `MAX_UPLOAD_BYTES = 10 MB`, `MAX_ROWS_PER_FILE = 5 000`, 200 pages per PDF.
- **Timeouts:** processing runs inside the request with a hard per-file parse budget (e.g., 20 s target); if exceeded, return a clear error with no partial persistence (transaction rollback).
- **Malformed input:** file-level failure → `422` with plain-language reason; row-level failure → row flagged with issue, rest of file preserved. Parser never crashes the request on one bad row.
- **Idempotency:** uploading the same file twice in the same owner creates a new document (same `file_hmac` is surfaced as a warning, not blocked, so users can re-upload after fixing).
- **Purge jobs:** lazy purge on each API request (private sessions expired, documents past retention, orphan sessions). **No scheduled cron in v1** — expiry is request-triggered only, so "auto-deleted in 24 h" is not claimed until a scheduler exists; a Phase 4 scheduled GitHub Action/Neon SQL job may call purge for hygiene.

---

## 13. Observability & logging

- Structured application logs carry IDs only (`request_id`, `owner_id` truncated/hashed, `document_id`, `run_id`, status, timings, rule/pass counts). Never log narrations, amounts, counterparties, VPAs, emails, file content or passwords.
- Audit trail (`audit_events`) is user-visible and records uploads, row fixes, confirmations, run creation, accept/reject decisions, category overrides, deletions, consent events and logins.
- Errors returned to users are plain-language codes (e.g., `balance_chain_broken`, `pdf_password_required`); internal stack traces stay server-side.
- No third-party analytics, session replay, or error trackers on upload/report pages; if added later, self-hosted or consent-gated.

---

## 14. Key architecture decisions

| # | Decision | Rationale |
|---|---|---|
| A1 | Sync processing in-request; no Celery/queue in MVP | files are small; one free container; fewer moving parts |
| A2 | Pure analysis library separate from services/DB | deterministic tests, golden answer keys, no I/O in rules |
| A3 | Integer paise + positive amounts + explicit direction | eliminates float/sign bugs; matches statement semantics |
| A4 | Evidence lineage via `import_rows` | every finding can quote the original row; enables preview/fix |
| A5 | Match *groups* with rule IDs & status | models 1:1, fee-adjusted, batch, refunds, and uncertainty honestly |
| A6 | Word-coordinate PDF extraction for GPay | sample PDF has no usable tables; lines are 3-row blocks |
| A7 | `.xls` via xlrd + header detection by semantics | HDFC sample is legacy BIFF with preamble/mask/footer rows |
| A8 | Private Session default; optional account | trust differentiator; no data stored unless user keeps it |
| A9 | Render Free + Neon Free (Singapore) for MVP | ₹0, no card, external Postgres avoids Render's 30-day expiry |
| A10 | Ruleset/parser versions stored with results | reproducible outputs; safe rule evolution |
| A11 | No AI in v1 | removes privacy surface and non-determinism; layout mapping is rule-based + user-confirmed |
| A12 | Single Docker image serves SPA + API | one free service, same-origin cookies, simple CSP |

---

## 15. Evolution path (not v1)

- **Phase 3b:** HDFC PDF statement parser and GPay PDF parser hardening; additional month/bank fixtures.
- **v2 AI layout helper:** headers + masked skeleton only, mapping suggestion confirmed by user; behind a setting.
- **Merchant mode:** batch settlement groups (M3), MDR/fee catalog, aggregator narrations; schema already supports many-to-one groups.
- **Multi-account/self-transfer netting:** multiple bank documents and linked-account handling.
- **Email:** HTTPS email API for password reset/verification.
- **Local-only mode research:** client-side/WASM extraction to keep files entirely in the browser; evaluated only after v1.
- **Additional providers:** new bank/app = new adapter + fixtures; no change to engine.

---

## 16. Out of scope

Bank/netbanking login or scraping, OTP/PIN collection, payment initiation, filing taxes, investment advice, card statement PDFs, OCR of scanned images, mobile apps, merchant settlement reconciliation, AI-generated matches or categories, and real-time transaction monitoring.
