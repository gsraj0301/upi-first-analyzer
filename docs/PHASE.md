# PHASE — Delivery Plan & Status

**Project:** UPI-First Finance Analyzer (working title)
**Related:** `ARCHITECTURE.md`, `SPEC.md`, `RULES.md`, `TRUST_PRIVACY.md`, `MEMORY.md`
**Last updated:** 2026-12-26

---

## How phases work

- Each phase has **deliverables**, an **exit criterion** (tests/artefacts that must pass), and **no silent scope creep**. Anything outside a phase goes to the backlog in `SPEC.md §13`.
- Phases can overlap only in documentation; code for Phase N+1 starts after Phase N exit criteria pass.
- Every rule/parser change updates `RULES.md` + fixtures + ruleset/parser version (`RULES.md §9`).
- Effort estimates are solo-part-time rough guides, not deadlines.

---

## Status at a glance

| Phase | Name | Status |
|---|---|---|
| 0 | Spec, docs & scaffold | **Complete** (Docker build deferred — see notes) |
| 1 | Data foundation (synth generator, HDFC Excel pipeline, validators) | Not started |
| 2 | Upload → preview → fix + Private Session + privacy features | Not started |
| 3a | Reconciliation + fees + categories + review UI | Not started |
| 3b | PDF parsers: HDFC PDF + GPay PDF | Not started |
| 4 | Dashboard, export, trust pages, security review, deploy | Not started |

---

## Phase 0 — Spec, docs & scaffold

**Goal:** lock decisions in docs and stand up a compiling, linted, tested repo skeleton that CI can verify before any feature work.

### Deliverables
- [x] `docs/ARCHITECTURE.md` — components, data flows, data model, stack, deployment, decisions
- [x] `docs/SPEC.md` — requirements FR-xx, canonical schemas, UI screens, API contracts, acceptance criteria, synthetic spec
- [x] `docs/RULES.md` — N/V/M/O/F/C rule catalogs, parameters, examples, change policy
- [x] `docs/TRUST_PRIVACY.md` — data inventory/retention, Private Session, DPDP checklist, threat model, security baseline, incident runbook
- [x] `docs/PHASE.md` — this plan
- [x] `docs/MEMORY.md` — full conversation context, locked decisions, sample findings, open questions
- [x] `.gitignore` with `sample/`, `.env*`, venv, node_modules, dist, caches, DB files, coverage
- [x] `backend/` FastAPI skeleton: `pyproject.toml`, `app/main.py`, `app/core/config.py`, `app/db/{base,session}.py`, `app/api/routes/health.py`, package placeholders (`models`, `schemas`, `services`, `processing`, `analysis`), Alembic scaffold, `tests/test_health.py`
- [x] `frontend/` React + Vite + TS + Tailwind + Chart.js skeleton: `package.json`, configs, eslint, minimal landing shell calling `/api/health`, build passes
- [x] `tools/synth` stub: scenario registry + `--list` CLI; generator implemented in Phase 1
- [x] `Dockerfile` (multi-stage Node build + Python runtime serving SPA + API, alembic upgrade on start), `docker-compose.yml` (local Postgres + API), `render.yaml` (Render Free blueprint)
- [x] `.github/workflows/ci.yml`: backend lint/mypy(analysis)/tests/synth-list + frontend lint/typecheck/build
- [x] Local verification: `pytest`, `ruff`, `mypy`, `tools/synth --list`, `npm run lint`, `npm run typecheck`, `npm run build` all pass
- [x] `git init` (branch `main`) with `sample/` ignored — **no commit made** (only on explicit request)

### Exit criteria
1. All six docs exist and agree with each other on IDs, endpoints, table names, retention numbers.
2. Backend skeleton: `pytest` passes health test; `ruff check .` clean; `mypy` passes on `app/analysis`.
3. Frontend skeleton: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build` all succeed on Node 18.
4. `python -m tools.synth.cli --list` prints planned scenarios.
5. `git status` shows `sample/` (real statements) untracked/ignored — never staged.
6. Dockerfile builds (verified locally if Docker present; otherwise verified structurally and in Phase 4).

### Phase 0 notes
- Node 18.19 is installed locally → toolchain pinned to Vite 5 / ESLint 9 / React 18 (Node 20+ compatible too).
- Python 3.12.3 → backend requires ≥ 3.12.
- Local dev defaults to SQLite (`sqlite:///./dev.db`); CI/Postgres use `DATABASE_URL=postgresql+psycopg://...`.
- `sample/` holds the user's real HDFC `.xls` + GPay PDF copies; they are gitignored and used only for local acceptance in Phase 3.

### Phase 0 verification (2026-12-26, local machine: Python 3.12.3, Node 18.19.1)
- Backend: `.venv/bin/ruff check .` → clean; `.venv/bin/mypy app/analysis` → clean; `.venv/bin/pytest` → 2 passed; `.venv/bin/alembic upgrade head` → runs against SQLite (no migrations yet); `python3 -m tools.synth.cli --list` → 21 scenarios (exit 0), unknown scenario → exit 2.
- Frontend: `npm install` clean with 0 engine warnings after pinning ESLint toolchain to Node-18-compatible versions (exact versions in `package.json`); `npm run lint`, `npm run typecheck`, `npm run build` → all pass; `dist/` produced.
- Git: `git init -b main`; `git check-ignore` confirms `sample/` and both real files are ignored; **no commit created**.
- YAML: `render.yaml`, `docker-compose.yml`, `.github/workflows/ci.yml` parse cleanly.
- SPA serving smoke test (simulating container `STATIC_DIR`): built `dist/` copied to `backend/static` → `GET /` returns `200 text/html`, `GET /api/health` returns `200`; temp copy removed after test.
- Docker: CLI not installed on this machine (`docker: command not found`), so the image build is **not verified locally**; Dockerfile is structurally written (multi-stage Node 20 build → Python 3.12 runtime, alembic upgrade then uvicorn on `$PORT`). Re-verify with `docker build -t upi-analyzer .` when Docker is available (tracked as Q9; otherwise verified in Phase 4).

---

## Phase 1 — Data foundation (~1 week)

**Goal:** a deterministic synthetic generator and a validated HDFC Excel pipeline that runs standalone, with zero UI/DB coupling in the core logic.

### Deliverables
- [x] `tools/synth`: seeded deterministic generator producing per scenario → HDFC-style `.xls`/`.xlsx`/CSV + GPay-shaped structured JSON/CSV (Phase 1 scope; PDF writer/parser deferred to Phase 3b) + `answer_key.json`; scenarios §10.1 of `SPEC.md` and 12 layout variations §10.2; CLI `--scenario`, `--all`, `--layouts-only`, `--out`, `--seed`, `--list` (stdlib-only list); deterministic JSON sorting and `.xlsx` normalized archives so `--all` is byte-identical.
- [x] Canonical schemas (`app/schemas/common.py`, `table.py`): `NormTxn`, `ProcessedRow`, `RowCheck`, `StatementMeta`, document metadata, extraction/raw-table types.
- [x] `app/processing/extractors`: CSV, XLS/XLSX (header detection by semantic names anywhere in sheet; skip preamble/mask/footer; multi-sheet), magic/sniffing (`_decode_text` rejects binary/NUL, wraps parse failures), caps; adapter base (`parser_id`, `parser_version`).
- [x] `app/processing/mapping`: HDFC provider template (header synonyms, preamble metadata, multi-sheet, variants: withdrawal/deposit vs single amount + DR/CR/sign, Indian grouping, date formats incl. Excel serial).
- [x] `app/processing/normalizers`: N01–N11 rules — dates, amounts → paise, direction, channel, tokenizer, ref/RRN extraction (`ref_quality`), VPA, counterparty, remarks, app status + txn type, linked-account hint, prepass fee tokens (longest pattern wins).
- [x] `app/processing/validators`: V01–V09 — required fields, date sanity (1-day settlement tolerance), duplicates, balance chain, opening balance presence, monotonic dates, conflicting direction; pure keyed dicts merged by `pipeline._merge_checks`; file caps V08.
- [x] `app/analysis/money.py`: paise parsing/formatting (Indian grouping), `gst_18` half-up, arithmetic helpers (no floats).
- [x] Tests: unit tests for every N/V rule (positive + negative matrix), hypothesis properties for money/balance, extractor tests, parser fixtures for 12 HDFC layout variants committed under `backend/tests/fixtures/layouts/`, golden generator tests (21 scenarios + answer-key contract + determinism + CLI).
- [x] CI extended: generator + parser + validator + golden tests run in backend pytest; synth smoke step in `.github/workflows/ci.yml`.

### Exit criteria
- [x] All 21 synthetic HDFC scenarios parse with expected row counts, zero unexplained balance mismatches, corrupted/duplicate rows flagged per answer keys (pipeline checks == answer-key checks for every scenario).
- [x] Layout-variation fixtures (12 variants × available formats) pass without code changes.
- [x] Zero `float` usage in money paths (AST purity test); pandas not imported in `analysis/` or `processing/`.
- [x] Coverage of N/V rules by tests (every rule ID has a positive and negative case in `tests/unit/test_rule_matrix.py`).

### Explicitly not in Phase 1
DB models/migrations, API endpoints beyond health, UI, matching engine, GPay PDF parser/writer (encrypted `password_pdf` scenario is represented by JSON meta + `expected_error` only). Fee/category engines are Phase 3a; Phase 1 stores only fee candidates/category ground truth in answer keys.

### Phase 1 verification (2026-12-26, local machine)
- Backend: `.venv/bin/ruff check .` clean; `.venv/bin/mypy app/analysis app/schemas app/processing` clean (22 source files); `.venv/bin/pytest` → **206 passed** (unit, property, golden, layout, CLI, purity).
- Synth CLI: `python3 -m tools.synth.cli --list` → 21 scenario IDs without third-party imports (subprocess test asserts `openpyxl`/`xlwt`/generator not imported); `--scenario` unknown → exit 2; two `--all --out` runs at seed 42 byte-identical (`diff -rq` exit 0); layout fixtures regenerated in `backend/tests/fixtures/layouts/` (12 variants).
- Key implementation decisions recorded in `MEMORY.md` §2.6/§3: structured GPay fixture in Phase 1; `RowCheck` gains semantic `code`; canonical hints `bank:<slug>:<last4>`/`card:<slug>`/`unknown`; N03 missing vs V07 conflicting direction; N11 longest-pattern fee candidate; V02 1-day settlement tolerance; deterministic `.xlsx` writer.

---

## Phase 2 — Upload → preview → fix + Private Session + privacy features (~1.5 weeks)

**Goal:** a real user can open the app, start a Private Session, upload an HDFC file, fix flagged rows, confirm, and see the Privacy Receipt — with derived data persisted and raw files never stored.

### Deliverables
- [ ] Models + Alembic migration for `owners`, `users`, `sessions`, `consents`, `documents`, `import_rows` (and `audit_events`, `user_category_rules` scaffolding).
- [ ] Session/auth: `POST /api/session/private`, register/login/logout/me, argon2id, cookie + CSRF, lazy purge; private→account upgrade keeps data.
- [ ] Upload pipeline service: `POST /api/documents` (multipart, caps, magic-byte check, in-memory/tmpfs temp with `finally` delete, provider auto-detect, HDFC Excel), persist derived rows + document, response incl. Privacy Receipt.
- [ ] Row APIs + preview fix: `GET rows`, `PATCH row` (revalidate + update txn), `confirm` (blocks on error rows), `DELETE document` (with `force` semantics).
- [ ] Privacy APIs: `GET /api/privacy/summary`, `POST /api/privacy/delete-all`, account delete; audit events for upload/fix/confirm/delete/consent/auth.
- [ ] Frontend: Landing (trust copy), Consent & Upload screen (password field present but disabled/annotated until Phase 3b), Row preview/fix screen (mobile cards + flagged first), Privacy centre (what-we-store, receipts, delete), basic nav/state; `/api/health` status removed from landing.
- [ ] Security hardening baseline: headers/CSP middleware, secure cookies, ratelimits (login/upload), no-PII logging filter, `.env` handling.
- [ ] Tests: API flow tests (upload→fix→confirm), raw-file-not-stored assertion, two-owner isolation, purge tests, CSRF/auth tests, header tests, HTML/CSS lint.

### Exit criteria
- End-to-end in browser: Private Session → upload sample-shaped synthetic HDFC file → see rows + flags → fix → confirm → Privacy Receipt counts match DB → delete-all removes data.
- Automated tests: isolation green; raw file never written to disk (temp dir empty after request); purge idempotent.
- Error states shown in plain language for caps, unsupported type, missing header.

### Not in Phase 2
GPay PDF parsing (3b), reconciliation, fees, categories UI, dashboard/export.

---

## Phase 3a — Reconciliation, fees, categories, review UI (~1.5 weeks)

**Goal:** two confirmed documents (bank Excel + synthetic GPay-shaped structured fixture until 3b) produce explainable groups, open items, fee findings, and categories with a working review UI.

### Deliverables
- [ ] Models: `transactions` fields complete (incl. `category_rule`), `user_category_rules`, `reconciliation_runs`, `match_groups`, `group_members`, `evidence`, `fee_findings`; migrations.
- [ ] `app/analysis/matching`: P0 partition + passes M1, M2, M4, M5, M4', M3; deterministic ordering/tie-breaks; candidate sets; scores; `ReconciliationResult` incl. evidence + arithmetic.
- [ ] `app/analysis/open_items.py`: O01–O10 (+O99) classifier with priority.
- [ ] `app/analysis/fees.py`: F01–F11, anchored tokens, guards, GST 18% + pair ±1 paise, recurrence, statuses, explanation templates.
- [ ] `app/analysis/categories.py`: taxonomy, seeded keywords, precedence, user rules, overrides, evidence (`category_rule`).
- [ ] `app/analysis/engine.py` + service; `POST /api/reconciliations`, `GET` run/groups, `POST /api/groups/{id}/decision`; `GET /api/categories`, `PATCH /api/transactions/{id}/category` (optional `save_rule`), category-rule CRUD.
- [ ] Frontend: Reconciliation setup + results (summary cards; tabs Exact / Suggested / Open by reason / Fees; evidence drawer; Accept/Reject), Categories screen (inline edit + save rule + manage rules), audit of decisions visible.
- [ ] Golden tests from `tools/synth` answer keys for all scenarios (§10.1 SPEC) + layout variants; rule unit tests; decision/override persistence tests; isolation tests for runs/groups.
- [ ] **Local acceptance run (developer machine, not CI):** the real unmasked HDFC `.xls` + GPay PDF-parsed fixture (or GPay structured extraction from the sample in dev) confirming `SPEC.md §11.1` counts; with masked copy confirm M5 fallback behaviour. Results recorded in `MEMORY.md`.

### Exit criteria
- Golden suite: 100% match on unambiguous scenarios; zero forced matches; ambiguous cases produce O08 only; fees + GST pairs correct; category prec validates sample-known picks.
- Real-sample local check matches the expected 112 matches + open-item breakdown (fees 0 in that month).
- API isolation + ordering determinism tests green (same input → identical output twice).
- Review UI works on mobile viewport: evidence drawer shows source lines + rule + arithmetic.

### Not in Phase 3a
GPay PDF parser (3b), dashboard charts, exports, deploy.

---

## Phase 3b — PDF parsers: HDFC PDF + GPay PDF (~1.5 weeks)

**Goal:** real PDFs from both providers parse reliably behind the same normalized schema; password-protected PDFs supported in memory.

### Deliverables
- [ ] GPay PDF adapter: word-coordinate line/block reconstruction (no table extraction), date-anchored blocks, detail parsing (`Paid to`/`Received from`/`Self transfer to`), amount, UPI ref (full when 12 digits), bank/card hints, `| Paid for … with UPI Circle` remarks, repeated header/footer skipping, cross-page block dedupe, page cap; parser_version `gpay_pdf@1`.
- [ ] HDFC PDF adapter: HDFC statement PDF layout (non-table or table where available), preamble/metadata (period, account masked), column extraction (Date, Narration, Chq/Ref, Value Dt, Withdrawal, Deposit, Closing Balance), wrapped narration assembly, footer stop; parser_version `hdfc_pdf@1`.
- [ ] PDF password path: `pdf_password` form field, max 2 attempts, clear 422 codes, in-memory decrypt only; no password logging.
- [ ] Statement PDF extraction interface + fixtures: synthetic PDFs generated from `tools/synth` (committed fixtures, synthetic data only) for all matching scenarios; optional local test with real sample PDFs (not committed).
- [ ] UI: enable PDF upload for `bank_statement`/`upi_report`, password prompt when required, provider hints.
- [ ] Tests: fixture parsing for both providers, password tests, malformed/encrypted/corrupt PDF errors, wrapped narration, multi-page blocks; golden scenarios rerun via PDF fixtures.

### Exit criteria
- Both PDF fixtures pass same golden expectations as Excel/structured equivalents (row counts, refs, hints, parsed fields).
- Real GPay sample PDF (local only) parses to 125 blocks with expected type/hint counts (116 paid, 8 received, 1 self-transfer; hints 112 HDFC-linked, 8 other-account received, 2 other-account paid, 3 card), matching `SPEC.md §11.1`.
- Password-protected synthetic PDF flow works; wrong/absent password returns clean errors.
- Malformed PDFs never 500; they return plain-language 422 or flag rows.

### Not in Phase 3b
OCR of scanned images, PhonePe/Paytm adapters, PDF layout changes beyond fixtures.

---

## Phase 4 — Dashboard, export, trust pages, security review, deploy (~1–1.5 weeks)

**Goal:** public demo on free stack with trust surfaces, exports, and a signed-off security/privacy checklist.

### Deliverables
- [ ] Dashboard: Chart.js spend-by-category doughnut, fee trend (if multi-period), summary cards, top categories/merchants; run metadata (ruleset/parser versions, window, docs); text alternatives.
- [ ] Exports: XLSX (Summary, Match Groups, Open Items, Fees, Transactions, Evidence) + PDF report (summary, groups, evidence appendix, methodology, privacy note); generated from stored run data only.
- [ ] Trust surfaces: `/privacy` notice (versioned), `/trust` or `/security`, `/.well-known/security.txt`, footer contact/grievance email, claim copy checked against `TRUST_PRIVACY.md §11`; consent version bumped to match live notice.
- [ ] Privacy centre completion: export data, delete account (password confirm), audit log view, consent/retention status; retention purge verified.
- [ ] Compliance/security: ASVS L1-subset self-review, friendly external review, dependency/secret scans, incident runbook filled with real contacts, subprocessor list live.
- [ ] Deploy: Render Free (Singapore) + Neon Free (Singapore) via `render.yaml`; secrets in Render env; migrations on deploy; verify cold start, upload caps, 10 MB, 5k rows; pace bandwidth (5 GB/mo); set spend alerts.
- [ ] CI/CD: main → Render auto-deploy; CI runs full gate; docs updated.
- [ ] Demo package: synthetic-only demo files (NOT the real samples) for the landing "try sample"; walkthrough; screenshots with no real data.
- [ ] Post-deploy verification checklist (health, private session, upload, reconcile, export, delete, headers, logs hygiene, Neon storage).

### Exit criteria
- Public URL reachable; full Private Session journey works end-to-end with synthetic demo files; export files open; deletion verified in DB and UI.
- Pre-launch checklist in `TRUST_PRIVACY.md §12` signed off; `RULES.md`/`SPEC.md`/`MEMORY.md` updated.
- No real statement data in public demo, repo, logs, exports shared externally.

---

## Cross-phase test gates & commands

| Gate | Command (from repo root) |
|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check .` |
| Backend types | `cd backend && .venv/bin/mypy app/analysis` |
| Backend tests | `cd backend && .venv/bin/pytest -q` |
| Synth CLI list | `python3 -m tools.synth.cli --list` |
| Synth full run | `backend/.venv/bin/python -m tools.synth.cli --all --out /tmp/upi-synth --seed 42` (from repo root) |
| Frontend lint | `cd frontend && npm run lint` |
| Frontend types | `cd frontend && npm run typecheck` |
| Frontend build | `cd frontend && npm run build` |
| Synth golden (Phase 1+) | `cd backend && .venv/bin/pytest -q tests/golden` |
| Docker build (Phase 4) | `docker build -t upi-analyzer .` |

CI (`.github/workflows/ci.yml`) runs backend lint/tests/synth and frontend lint/typecheck/build on every push/PR.

---

## Local acceptance protocol for real samples (Phase 3, dev-only)

1. Real files stay in `sample/` (gitignored): HDFC `.xls` (masked copy + unmasked original) and GPay PDF.
2. Run locally through the upload → preview → confirm → reconcile flow; never paste or commit contents.
3. Unmasked HDFC expectation: 112 `exact` groups (M1), all same-day/exact-amount; open items: 2 bank-only UPI DR (O10), 1 bank-only UPI CR (O10), 8 non-UPI bank rows (O05), 13 external GPay rows (O03); fees: 0; balance chain: 0 mismatches.
4. Masked HDFC copy expectation: same 112 pairs as `likely` (M5 fallback), no M1 (refs masked).
5. Record counts + any deviations in `MEMORY.md`; fix parser/rules if a deviation is a bug; if sample reality differs from docs, update docs + `RULES.md` (version bump if rules change).
6. Do not add real data to `backend/tests/fixtures/`; only synthetic/anonymized fixtures live in CI.

---

## Risks & mitigations

| Risk | Phase | Mitigation |
|---|---|---|
| GPay/PDF layout changes or extraction spacing quirks | 3b | word-coordinate parser, tolerant regexes, fixtures, fail to flagged row, isolated adapter with version |
| HDFC Excel/PDF variants (single amount col, date formats, wrapped narrations) | 1/3b | header detection by semantics, variants fixtures, user mapping fallback |
| Overfitting to one sample | 1/2 | synthetic layout-variation suite in CI; no real data in tests |
| Money/rounding bugs | 1/3a | integer paise, Decimal boundaries, property tests, half-up GST tests (odd amounts) |
| False matches | 3a | auto only for M1/M2-exact/M4-full-ref; M5 unique only; golden assertions |
| Privacy regressions | 2/4 | raw-file-not-stored test, log redaction test, isolation tests, checklist |
| Free-tier limits (sleep, 512 MB, 5 GB bandwidth, Neon scale-to-zero) | 2/4 | in-request caps, no raw downloads, derived-only storage, retention purge, demo files small |
| Render blocks SMTP | 2/4 | password auth only; no email flows; HTTPS email API later |
| Scope creep (merchant mode, AI, PDFs early) | all | phases enforce order; AI and merchant mode in backlog only |
| Cold starts annoying first users | 2/4 | acceptable for prototype; optional uptime ping; Cloud Run alternative documented |
| Data residency questions | 4 | disclose Singapore region on trust page; India stack ready as deployment change |

---

## Backlog (do not start before Phase 4)

Manual row linking; TOTP 2FA; email verification + password reset via HTTPS email API; user-selectable retention; PhonePe/Paytm adapters; HDFC PDF layout variants beyond fixtures; merchant settlement (M3 workflow, MDR catalog); multi-account/self-transfer netting; AI layout helper (headers + masked skeleton only, user-confirmed, setting-gated); client-side/WASM processing spike; public changelog; scheduled purge cron.
