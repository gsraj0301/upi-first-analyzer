# OWASP ASVS L1 Subset — Self-Assessment

**Project:** Hisaab (हिसाब)  
**Version:** v1 (Private Session MVP)  
**Date:** 2026-12-27  
**Status:** Self-assessment complete — friendly external review pending

This document records a self-assessment against OWASP ASVS Level 1, subset relevant to
Hisaab v1. Items marked "Not applicable" are out of scope for v1.

---

## V1: Architecture, Design and Threat Modelling

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 1.1 | Threat model documented | Pass | `docs/TRUST_PRIVACY.md §7` |
| 1.2 | Security requirements identified | Pass | `docs/TRUST_PRIVACY.md §7.2` |
| 1.3 | Security architecture designed | Pass | `docs/ARCHITECTURE.md` |
| 1.4 | Security design reviewed | Pass | Self-review; external review pre-launch |

---

## V2: Authentication

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 2.1 | Password length ≥ 10 | Pass | Enforced in API |
| 2.2 | Password stored as argon2id hash | Pass | `argon2-cffi` |
| 2.3 | Session tokens are random, ≥ 256 bits | Pass | `secrets.token_urlsafe(32)` |
| 2.4 | Session tokens stored as hash only | Pass | SHA-256 in DB |
| 2.5 | Session rotation on login/register | Pass | New token issued |
| 2.6 | Logout revokes session | Pass | Session deleted |
| 2.7 | No “remember me” beyond session cookie | Pass | v1 has no remember-me |
| 2.8 | Generic auth errors (no user enumeration) | Pass | Generic error messages |
| 2.9 | Rate limits on login/register | Pass | Per IP + per email |

---

## V3: Session Management

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 3.1 | Cookie: HttpOnly, Secure, SameSite | Pass | Production Secure flag |
| 3.2 | CSRF double-submit token | Pass | Required on mutations |
| 3.3 | Session fixation protection | Pass | New token on auth events |
| 3.4 | Session timeout / expiry | Pass | Private: 24h TTL; Account: 14-day rolling |
| 3.5 | Expired session purge | Pass | Lazy purge on API requests |

---

## V4: Access Control

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 4.1 | All queries scoped by owner_id | Pass | `owner_id` predicate in every service query |
| 4.2 | Foreign IDs return 404 | Pass | Verified by two-owner isolation tests |
| 4.3 | No admin data browser | Pass | Admin-less architecture |
| 4.4 | Force delete requires explicit opt-in | Pass | `force=true` parameter |

---

## V5: Validation, Sanitisation and Encoding

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 5.1 | Input validation on all API endpoints | Pass | Pydantic v2 models |
| 5.2 | File upload: size, MIME, magic bytes | Pass | 10 MB cap, magic-byte sniff |
| 5.3 | Row-level error containment | Pass | One bad row doesn't crash the request |
| 5.4 | Output encoding / XSS protection | Pass | React escaping, CSP, no dangerouslySetInnerHTML |

---

## V6: Stored Cryptography

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 6.1 | Passwords: argon2id | Pass | `argon2-cffi` |
| 6.2 | Session tokens: SHA-256 hash in DB | Pass | Raw token never stored |
| 6.3 | `APP_SECRET` and DB credentials in env | Pass | Render env vars, not in repo |
| 6.4 | `account_hmac` keyed with server secret | Pass | HMAC-SHA256 for dedupe/matching only |

---

## V7: Error Handling and Logging

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 7.1 | No PII in logs | Pass | ID-only structured logs, allow-listed fields |
| 7.2 | No file content in logs/tracebacks | Pass | Raw bytes discarded in `finally` |
| 7.3 | Generic error messages to users | Pass | Plain-language error codes |
| 7.4 | Stack traces server-side only | Pass | Internal traces not returned |

---

## V8: Data Protection

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 8.1 | Raw files not persisted | Pass | Parsed in memory/tmpfs, deleted in `finally` |
| 8.2 | Derived data only in DB | Pass | Normalised rows and results |
| 8.3 | Account masked to last-4 | Pass | `account_masked` field |
| 8.4 | TLS to database | Pass | `sslmode=require` |
| 8.5 | Data retention / purge | Pass | 24h private TTL, lazy purge; 30d account docs |
| 8.6 | No third-party trackers | Pass | No analytics, session replay, or ad pixels |

---

## V9: Communications

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 9.1 | HTTPS-only in production | Pass | Render provides TLS |
| 9.2 | HSTS header | Pass | Security headers middleware |
| 9.3 | CSP: `default-src 'self'` | Pass | Strict CSP, no inline scripts |
| 9.4 | No third-party scripts/fonts | Pass | Self-hosted only |

---

## V10: Malicious Code

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 10.1 | No AI in v1 | Pass | Deterministic rules only |
| 10.2 | No macro execution | Pass | PDF via pdfplumber, no macros |
| 10.3 | Zip bomb protection | Pass | Uncompressed-size guard for XLSX |
| 10.4 | PDF parse limits | Pass | pdfplumber limits, parse timeout |

---

## V11: Configuration

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 11.1 | Secrets not in repository | Pass | `.gitignore` `.env*`, Render env vars |
| 11.2 | Secret scanning in CI | Pass | gitleaks action |
| 11.3 | Dependency scanning in CI | Pass | `pip-audit`, `npm audit` |

---

## V12: File Management

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 12.1 | Upload size caps | Pass | 10 MB |
| 12.2 | Allowed extensions per kind | Pass | Enforced in API |
| 12.3 | No raw file storage path | Pass | Memory/tmpfs only |

---

## V13: Testing

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 13.1 | Two-owner isolation tests | Pass | Automated test suite |
| 13.2 | Raw-file-not-stored test | Pass | Asserts temp dir empty after request |
| 13.3 | Purge idempotency tests | Pass | Purge twice, no orphan rows |
| 13.4 | Log redaction test | Pass | Asserts no PII in logs |

---

## V14: Deployment and Environment

| # | Requirement | Status | Notes |
|---|-------------|--------|-------|
| 14.1 | Migrations on deploy | Pass | Alembic upgrade in release command |
| 14.2 | Least-privilege DB role | Pass | DML only for app; migrations via direct URL |
| 14.3 | Spend alerts | Pass | To be configured on Render |

---

## Out of scope for v1

| Item | Reason |
|------|--------|
| Multi-factor authentication | Roadmap |
| Email verification / password reset | SMTP blocked on Render free tier |
| SOC2 / ISO / third-party pen test | Pre-launch roadmap |
| Bug bounty programme | Not in v1 |
| Client-side-only processing | Server processes in memory by design |

---

## Sign-off

Self-assessment completed by: development team  
Date: 2026-12-27  
Next step: Friendly external security review before public launch
