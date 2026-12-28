# TRUST & PRIVACY — Design, Controls, and Claims Policy

**Project:** Hisaab (हिसाब) — UPI-first statement reconciliation
**Status:** Phase 0 baseline (locked 2026-12-26)
**Related:** `ARCHITECTURE.md`, `SPEC.md`, `RULES.md`, `PHASE.md`, `MEMORY.md`

> Not legal advice. Before public launch, the notice/consent text, retention terms and incident process should be reviewed against the DPDP Act, 2023 and the rules/notifications in force at that time.

---

## 1. Why trust is a first-class pillar

Target users hand over their most sensitive personal records — bank statements and payment histories — to an app they have never used. Two questions decide adoption:

1. **"Will they steal or misuse my data?"** → answered by architecture that stores as little as possible and shows receipts, not by badges or slogans.
2. **"Will their answers be honest and correct?"** → answered by deterministic rules, visible evidence on every result, never forcing a match, and clearly marking uncertainty.

Trust is therefore a **product feature** (Private Session, Privacy Receipt, what-we-store page, one-click deletion, evidence-first results) and an **engineering property** (no raw file storage, owner scoping, no tracking, hardened uploads), not a marketing page.

---

## 2. Promises (what we never do / what we always do)

### We never
- Ask for or accept **bank login credentials, debit card numbers, PINs, OTPs, CVV, or netbanking access**.
- Keep the **raw uploaded file** after processing or write it to persistent storage.
- Store **full account numbers**, full PAN, names, emails from statement preamble, or full VPAs beyond what is needed for matching/evidence.
- Send financial rows, narrations, amounts, counterparties or files to **AI or third-party analytics** (v1 has no AI; the v2 layout helper is restricted to headers + masked skeleton, user-confirmed).
- Run **third-party trackers, session replay, or ad pixels** on upload/report/privacy pages.
- Sell or share data; the business model is software subscription, stated plainly.
- Claim “bank-grade security”, “we cannot see your data”, or “100% secure”. The server processes files in memory, and our wording says exactly that.

### We always
- Process the raw file **in memory/tmpfs** and discard it before returning the upload response.
- Show a **Privacy Receipt** after each upload generated from actual database state.
- Scope every query to the current **owner** (Private Session or account); foreign IDs return `404`.
- Let the user **delete their data** at any time (delete document, delete all data). Account login and delete-account are **not part of v1** (Private Session only); the account-delete flow is deferred to post-v1.
- **Private Session** data carries a 24 h TTL. Expiry is enforced lazily — at the start of each API request expired owners and their data are purged (cascade). There is **no scheduled cron in v1**, so on a quiet app expired data can sit until the next request; do not claim "auto-deleted in 24 h" until a scheduler exists. User can end a session early via logout.
- Keep **derived data only** (normalized rows and results) with masked account display (`••••last4`) and keyed HMAC for dedupe/matching.
- Show the original narration/source line and rule ID on every match, open item, fee and category.

---

## 3. Data inventory & retention matrix

| Data | Why we have it | Where | Retention | Deletion |
|---|---|---|---|---|
| Raw uploaded file (CSV/XLS/XLSX/PDF) | parse once | request memory / tmpfs temp file only | **not persisted**; deleted in `finally` before response | automatic |
| Decrypted PDF bytes / password | parse locked PDF | memory only; never logged/stored | request-scoped | automatic |
| `documents` metadata (kind, provider, period, `account_masked` last-4, `account_hmac`, `file_hmac`, parser/ruleset version) | preview, matching, evidence, dedupe | Postgres (Neon SG) | Private Session: TTL (default 24 h), purged lazily on API requests (no scheduled cron in v1); account: 30 days (`ACCOUNT_RETENTION_DAYS`) | delete endpoints; lazy purge |
| `import_rows` (cells_json, checks_json) | preview/fix + line evidence | Postgres | same as parent document | cascade on doc delete/purge |
| `transactions` normalized rows incl. `narration_raw` | analysis, evidence, categories | Postgres | same as parent document | cascade |
| `reconciliation_runs`, `match_groups`, `group_members`, `evidence`, `fee_findings`, `subscription_findings` | results, dashboard, export | Postgres | same as parent documents (deleted with them) | cascade with force / purge |
| `user_category_rules` | user’s saved keyword rules | Postgres | until user deletes rule or account | user delete / account delete |
| `users` (email, argon2id hash) | optional account login | Postgres | until account deletion | hard delete on account delete |
| `sessions` (token hash, csrf secret) | auth | Postgres | Private: TTL; Account: 14 days rolling | logout, expiry, delete-all/account |
| `consents` (policy version, purpose, granted_at/withdrawn_at) | DPDP consent record | Postgres | life of owner + minimal record of withdrawal | account delete removes/hard-deletes per §6 |
| `audit_events` (actions, IDs, no PII payloads) | user-visible activity log, security | Postgres | same retention as owner data | deleted with owner data |
| Application logs | ops/debug | Render log stream (short retention) | IDs only (request_id, hashed owner, doc/run id, timing, rule counts); **no narrations/amounts/emails/files** | provider retention |
| Backups/snapshots | provider-managed DB durability | Neon (SG) | provider default (free tier limited; no raw files exist in DB) | provider policy |

`account_hmac` = HMAC-SHA256(server secret, normalized full account/instrument number) used only for matching GPay bank hints to the statement account and duplicate hints; never exposed. `account_masked` = last 4 characters only.

Retention defaults are configurable (`PRIVATE_SESSION_TTL_HOURS=24`, `ACCOUNT_RETENTION_DAYS=30`); changing them requires updating the public notice version and `MEMORY.md`.

### Third-party counterparty data (honest disclosure)
The app stores counterparty names and UPI IDs that appear in **your** statements. Those individuals are not Hisaab users and have not consented to Hisaab processing their data. We retain counterparty data only for your session/retention TTL and never contact, profile, or share those third parties. This is disclosed so you can decide whether to upload statements containing third-party identifiers.

---

## 4. Private Session and accounts

### 4.1 Private Session (default)
- `POST /api/session/private` creates `owners(kind=private, expires_at=now+TTL)` and sets an opaque `HttpOnly; Secure; SameSite=Lax` cookie. The raw token is never stored; only its hash.
- All features work identically under the private owner. Returns a CSRF token stored by the SPA in memory and sent as `X-CSRF-Token` on mutations.
- Expiry: default 24 h absolute. Lazy purge at the start of every API request deletes expired owners and cascades all data (request-triggered; no scheduled background job in v1). User can end early via logout.
- No email, no password, no name — the only data is what the statement itself provides (minimised per §3).

### 4.2 Optional account
- `POST /api/auth/register` with the Private Session cookie **upgrades the same owner in place** (`kind=account`, `expires_at=NULL`), keeping the analysis; without a cookie it creates a new account owner. Email is lowercased, validated, unique. Password ≥ 10 chars, stored as **argon2id** hash.
- Login creates a session (14-day rolling). Logout revokes the session. Rate limits on login/register (per IP + per email) with generic error messages.
- Account retention: documents and derived rows expire 30 days after upload (shown in the Privacy centre); saved category rules stay until deleted. Account deletion removes user, sessions, consents and all owner data.

### 4.3 Session security
- Cookie: `HttpOnly`, `Secure` (production), `SameSite=Lax`, path `/`; session token = ≥ 256-bit random, DB stores SHA-256 hash only.
- CSRF: double-submit token bound to session; required header on all mutating `/api` calls.
- Session fixation: new token issued on login/register/upgrade; old token invalidated.
- No “remember me” in v1 beyond the 14-day rolling account cookie.
- Passwords never logged or returned; hashing parameters kept current (argon2id defaults verified at build).

---

## 5. Transparency features

### 5.1 Privacy Receipt (after every upload)
Generated from actual DB state at response time; persisted in the document’s audit/event detail or recomputable. Contents:
```
Privacy Receipt — <timestamp IST>
File: <kind> · provider <hdfc|gpay|generic> · <size KB>
Read: 123 rows (statement period 01–30 Nov 2026)
Stored: 1 document, 123 import rows, 123 normalized transactions
Not stored: the uploaded file, PDF password, full account number (kept only ••••7679)
Expires: <auto-delete timestamp> (Private Session: 24h / account: 30 days)
Delete now: [Delete document] · [Delete everything]
```
It never claims more than the database contains; counts are queried, not hard-coded.

### 5.2 What we store (`GET /api/privacy/summary` + `/privacy` UI)
- Live counts and lists: documents (kind, provider, period, account ••••, uploaded, expires), counts of import rows/transactions/runs/fees/subscription findings/category rules, session mode + expiry, consent versions, retention configuration, subprocessors + regions, and a button per action (delete document, delete all data, delete account).
- Export of own data: **omitted from v1** per user decision; raw uploaded files are not retained and therefore cannot be exported (stated plainly).

### 5.3 Deletion semantics
| Action | Effect |
|---|---|
| Delete document | Cascades import_rows + transactions; runs referencing it are deleted (`force=true`) or deletion is blocked (`409 document_in_use`) until user confirms; audit event logged |
| Delete all my data | Deletes documents, rows, transactions, runs, groups, evidence, fee findings, subscription findings, category rules for the owner; keeps consent record and minimal deletion audit event |
| Delete account | **Deferred from v1** (Private Session only in v1). Post-v1: everything in “all data” plus user, sessions, consents, category rules; hard delete; confirmation requires password; audit event with no PII retained only if legally required (default: none retained) |
| Private Session expiry/logout | Purges owner + all data; nothing left to delete |
| Lazy purge | Runs at start of every API request; deletes expired private owners and documents past `expires_at`; deletions cascade. Request-triggered only — no scheduled cron in v1. |

Purge jobs are idempotent and covered by tests (purge twice, owner gone, no orphan rows).

### Deletion-log policy (SPEC §9.4; deferred from v1)
On account deletion (post-v1): remove **all** financial content — documents, import rows, transactions, categories and rules. Keep only a tiny, content-free record: “an account was deleted on this date” — no email, no amounts, no names. Purge that minimal log after 12 months. Honest wording: “All your financial data is deleted. We keep a minimal log that a deletion happened, for one year.”

---

## 6. India DPDP Act alignment (working checklist)

Aligned to the Digital Personal Data Protection Act, 2023 (and rules in force at launch). Items marked **MVP** are implemented in Phases 2–4; others are pre-launch/legal review tasks.

| DPDP aspect | Implementation |
|---|---|
| Lawful purpose & notice | Plain-English notice at first upload; purpose = provide reconciliation and expense analysis; no secondary use; versioned `consents` row (`policy_version`, `purpose`, `granted_at`) — **MVP** |
| Consent | Explicit checkbox before first upload, no pre-ticked boxes; withdraw = delete-all/account; private session consent still recorded under owner — **MVP** |
| Data minimisation | Only derived rows needed for reconciliation; raw files discarded; account masked; no PAN/DOB/phone/address collected — **MVP** |
| Purpose limitation | Data never used for ads, profiling, model training, or sold; no AI in v1 — **MVP** |
| Accuracy & correction | User can fix flagged rows and change categories; corrections audited — **MVP** |
| Storage limitation | TTL 24h (private) / 30d (account docs), purged lazily on API requests (no scheduled cron in v1; expiry not guaranteed auto-deletion until a scheduler exists) — **MVP** |
| Security safeguards | Controls in §7; TLS; provider at-rest encryption; owner scoping; upload hardening — **MVP** |
| Breach intimation | Incident runbook §10: notify affected users and the Data Protection Board without delay as required — **process + template before launch** |
| Grievance redressal | Named grievance contact (email) published in footer/privacy page; response within stated SLA — **before launch (open item)** |
| Data principal rights | Access (what-we-store + audit), correction (row fix/category), erasure (delete all/account) — **MVP** (export of own data omitted from v1) |
| Children’s data | Service restricted to 18+; consent wording affirms age — **MVP** (no age verification beyond affirmation) |
| Data residency | MVP data with Render + Neon in Singapore; stated clearly. India-residency swap (Cloud Run Mumbai + Supabase Mumbai) available before launch if required — **documented, decision open** |
| Sub-processors | Appendix §9; Render (hosting, SG), Neon (database, SG), GitHub (code/CI); no analytics/AI processors — **published list** |
| Record keeping | Consent, deletion and audit records per §3; no dark patterns; easy withdrawal — **MVP** |

---

## 7. Threat model & security baseline

### 7.1 Assets
Uploaded statements during processing; derived financial data in DB; account credentials/sessions; secrets (`APP_SECRET`, `DATABASE_URL`); integrity of rules/results; user trust/reputation.

### 7.2 Threats and mitigations
| Threat | Vector | Mitigation |
|---|---|---|
| Raw file leakage | temp files, disk, logs, crash reports | memory/tmpfs only; deleted in `finally`; no file content in logs/tracebacks; no upload path in web server disk; caps + timeouts |
| Cross-tenant access | IDOR, missing owner filter, guessed IDs | UUIDs (opaque v4) + `owner_id` predicate in every service query + automated isolation tests; foreign IDs → 404 |
| Account takeover | credential stuffing, brute force, weak session | argon2id; rate limits; generic errors; HttpOnly/Secure/SameSite cookie; strong random tokens; session rotation; CSRF tokens on mutations; optional 2FA later |
| CSRF / XSS / clickjacking | forms, injected content | SameSite=Lax + CSRF token; React escaping; no `dangerouslySetInnerHTML` on user data; strict CSP (self only, no inline), `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, Referrer-Policy; user text rendered as text |
| Malicious upload | zip bomb, parser exploit, huge PDF, encrypted PDF brute | size/page/row caps; magic-byte sniff; zip uncompressed-size guard for XLSX; PDF via pdfplumber limits; 1–2 password attempts; parse timeout; row-level error containment; no macro execution |
| Internal leakage | logs, error trackers, analytics | ID-only logs with allow-listed fields; no Sentry/analytics on app pages; error bodies generic; PII-redaction test scanning logs |
| Insider/admin access | operator reading data | no admin data browser; DB access only via app role; `APP_SECRET`/DB creds in Render env vars, not repo; least-privilege Neon role for app (DML only; migrations via direct URL) |
| Secrets in repo | env files, docs, history | `.gitignore` `.env*`; `render.yaml` uses `sync: false`; secret scanning in CI (gitleaks) + manual review; sample/ and any real files ignored |
| Supply chain | vulnerable/dep hijack | pinned lockfiles; `pip-audit` + `npm audit --audit-level=high` in CI; Dependabot; minimal dependency surface; no CDN scripts/fonts |
| Over-retention | forgotten data | TTL fields + lazy purge; what-we-store page shows expiry; tests assert purge |
| Backup exposure | provider snapshots | Neon provider encryption; no raw files exist; retention short on free tier; documented as residual risk |
| Misleading claims | marketing vs behaviour | claim policy §11; receipts generated from DB; tests assert raw file not stored |
| Denial of service / abuse | large or many uploads | size/row/page caps; IP/owner rate limits; free-tier timeout handling; clear 429/413/422 responses |

### 7.3 Hardening checklist (implemented Phases 2–4, tested)
- **Identity/session:** argon2id; token hashes; rotation on login/register; logout revokes; expired purge; password length ≥ 10; generic auth errors; rate limit login/register.
- **Authorization:** every query scoped by `owner_id`; automated two-owner test suite covering docs, rows, runs, groups, decisions, categories, exports, privacy endpoints; admin-less architecture.
- **HTTP:** HTTPS-only in prod; HSTS; CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`; `X-Content-Type-Options`; `Referrer-Policy: no-referrer`; `Permissions-Policy` minimal; CORS disabled (same-origin only); security headers via middleware + tested.
- **Uploads:** `Content-Length` + streamed cap; MIME/magic check; allowed extensions per kind; encrypted PDF password max 2 attempts; temp deletion in `finally`; parser exception → generic 422; no raw bytes in responses except export files.
- **Data:** derived-only; `account_masked` last-4; `account_hmac` keyed; TLS to DB (`sslmode=require`); provider at-rest encryption; Neon least-privilege app role; migrations via direct URL only.
- **Logging/audit:** allow-listed structured logs (no PII); user-visible audit events for uploads, fixes, confirms, runs, decisions, category changes, deletions, consent, auth events.
- **Dependencies/CI:** lockfiles committed; CI runs ruff, mypy (analysis), pytest (unit/golden/API/isolation/property), pip-audit, npm audit, ESLint, tsc, build; secret scan; no real data in CI or fixtures.
- **Pentest & review:** OWASP ASVS L1-subset self-assessment before launch; friendly external security review; pre-launch checklist §12 signed off.
- **Disclosure:** `/.well-known/security.txt`, security contact, 72h acknowledgement/SLA; no bug bounty in MVP.

### 7.4 Explicitly out of scope for v1 (stated honestly)
No third-party penetration test certificate, no SOC2/ISO, no 2FA, no email verification/password reset via email in the Render free prototype (SMTP blocked; HTTPS email API later), no client-side-only guarantee (server processes in memory by design). These are roadmap items, not implied promises.

---

## 8. Privacy Receipt & what-we-store copy rules

- Every number/label on trust screens must come from live DB state or documented config — no hard-coded claims like “raw files deleted for 10,000 users”.
- The privacy notice, `/privacy`, `/security` pages, and `TRUST_PRIVACY.md` must match each other and the code; changes to retention/processing require updating the notice version and `consents`.

---

## 9. Subprocessors & residency

| Subprocessor | Role | Data | Region |
|---|---|---|---|
| Render | hosts Docker web service (API + SPA) | request processing in memory; runtime logs (ID-only) | Singapore (free tier) |
| Neon | managed PostgreSQL | derived data, account creds, audit | Singapore `aws-ap-southeast-1` (free tier) |
| GitHub | source, CI | no production data; CI uses synthetic fixtures only | — |

Future optional: HTTPS email provider for password reset/verification; India-residency stack (Cloud Run `asia-south1` Mumbai + Supabase Mumbai) or Fly.io Mumbai. No analytics, ads, AI, or data brokers in v1.

---

## 10. Incident response runbook (draft)

1. **Detect** (user report/security contact/CI alert/log anomaly). Open incident log; assign owner.
2. **Contain** (revoke `APP_SECRET` → sessions/CSRF invalid; rotate DB credentials; disable affected endpoint; take service offline if data exposure suspected).
3. **Assess** scope: which data categories/owners affected, whether raw files exist (they should not), retention.
4. **Notify** affected users and the Data Protection Board per DPDP timelines/requirements (legal review); publish incident note on `/security` as appropriate.
5. **Remediate & recover**; purge exposed derived data if needed; rotate secrets; verify isolation tests and headers.
6. **Post-mortem**: root cause, timeline, fixes, docs/rule updates, update `MEMORY.md` + Phase checklist.

---

## 11. Claim policy (allowed vs forbidden wording)

| Allowed (true and testable) | Forbidden (false or unverifiable) |
|---|---|
| “No bank login, PIN or OTP — we only read the file you upload.” | “Bank-grade security”, “100% secure”, “unhackable” |
| “We never store your uploaded file — it is parsed in memory and discarded.” | “We can't see your data” / “we never see your data” (the server processes it) |
| “Only normalized rows are stored, account number only as ••••1234, deleted after your chosen period.” | “We don't store any data at all” (while storing derived rows) |
| “No AI touches your statements in v1.” | “AI guarantees accuracy” / “AI finds all hidden charges” |
| “We show the rule and source line behind every match; nothing is forced.” | “Perfect reconciliation” / “finds every single mismatch” |
| “You can delete everything in one click; the receipt shows what exists.” | “GDPR/DPDP certified” (no certification exists) |

---

## 12. Pre-launch checklist (Phase 4 sign-off)

- [ ] Two-owner isolation test suite green across all endpoints and exports.
- [ ] Logs/tracebacks verified free of PII/amounts/narrations (automated redaction test).
- [ ] Upload hardening tests: size cap, magic bytes, zip bomb, encrypted PDF attempts, parse timeout.
- [ ] Headers/CSP/HSTS tested; no third-party scripts/fonts/analytics on app pages.
- [ ] Raw-file-never-stored test: after upload, temp dir empty, DB has no raw bytes, receipt counts match DB.
- [ ] Purge tests: expired private session, expired account documents, delete-all, delete account (no orphan rows).
- [ ] Privacy notice + consent version published; `/privacy`, `/security`, `/.well-known/security.txt` live; contact/grievance email works.
- [ ] Retention config documented and visible in what-we-store page.
- [ ] Dependency audits + secret scan green; secrets only in Render env; `.env` ignored.
- [ ] Incident runbook reviewed; subprocessor/region list accurate.
- [ ] Claims in landing/FAQ checked against this policy; sample screenshots contain no real data.
- [ ] OWASP ASVS L1-subset self-review + friendly external review completed and fixes merged.
- [ ] `RULES.md` / `SPEC.md` / `TRUST_PRIVACY.md` / `MEMORY.md` updated with final state.

---

## 13. Open trust items to settle before public launch

1. Product name, legal entity, domain, real contact + grievance officer email.
2. Final retention defaults (24 h private / 30 days account) confirmed; option for user-selectable shorter retention considered later.
3. Residency decision: Singapore (free) vs India stack (Cloud Run Mumbai + Supabase Mumbai) before onboarding real external users. Personal sample testing on the free stack is acceptable with disclosure.
4. Password reset path (HTTPS email API) and email verification for accounts.
5. Whether to add TOTP 2FA for accounts (post-v1) and a public changelog for rule/policy versions.
6. Legal review of notice/consent wording and breach-notification procedure under DPDP.
