import { Alert } from './ui'

type SecurityViewProps = {
  onBack: () => void
}

export default function SecurityView({ onBack }: SecurityViewProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <nav className="mb-6">
        <button
          type="button"
          onClick={onBack}
          className="rounded-control text-sm font-semibold text-hisaab-teal-dark transition-colors duration-150 hover:underline"
        >
          ← Back
        </button>
      </nav>

      <h1 className="text-2xl font-bold text-hisaab-ink mb-2">Security</h1>
      <p className="text-sm text-hisaab-muted mb-6">
        Hisaab security baseline · v1
      </p>

      <nav className="flex flex-wrap gap-4 mb-6 text-xs text-hisaab-muted">
        <a href="#architecture" className="text-hisaab-teal-dark hover:underline">Architecture</a>
        <a href="#authentication-sessions" className="text-hisaab-teal-dark hover:underline">
          Authentication &amp; sessions
        </a>
        <a href="#access-control" className="text-hisaab-teal-dark hover:underline">Access control</a>
        <a href="#upload-hardening" className="text-hisaab-teal-dark hover:underline">Upload hardening</a>
        <a href="#logging-monitoring" className="text-hisaab-teal-dark hover:underline">
          Logging &amp; monitoring
        </a>
        <a href="#dependencies-supply-chain" className="text-hisaab-teal-dark hover:underline">
          Dependencies &amp; supply chain
        </a>
        <a href="#transparency" className="text-hisaab-teal-dark hover:underline">Transparency</a>
        <a href="#security-contact" className="text-hisaab-teal-dark hover:underline">Security contact</a>
      </nav>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="architecture" className="text-sm font-semibold text-hisaab-ink mb-3">
          Architecture
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          Hisaab is a mobile-first web app (React + Vite + Tailwind) with a FastAPI backend
          (Python 3.12, SQLAlchemy, Alembic) and SQLite/PostgreSQL database. Processing is
          synchronous and in-request; raw files are parsed in memory/tmpfs and discarded before
          the response is sent.
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="authentication-sessions" className="text-sm font-semibold text-hisaab-ink mb-3">
          Authentication & sessions
        </h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>Private Session (default): no signup, no email, no password. Session cookie is HttpOnly, Secure, SameSite=Lax.</li>
          <li>Session token is ≥ 256-bit random; database stores only its SHA-256 hash.</li>
          <li>CSRF double-submit token required on all mutating API calls.</li>
          <li>Optional account: email + password (≥ 10 chars, argon2id hash). Passwords are never logged or returned.</li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="access-control" className="text-sm font-semibold text-hisaab-ink mb-3">Access control</h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>Every database query is scoped by `owner_id`. Foreign or expired IDs return 404.</li>
          <li>Two-owner isolation tests cover documents, rows, runs, groups, decisions, categories, exports, and privacy endpoints.</li>
          <li>Admin-less architecture — no admin data browser.</li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="upload-hardening" className="text-sm font-semibold text-hisaab-ink mb-3">Upload hardening</h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>File size cap: 10 MB; row cap: 5,000; PDF page cap: 200.</li>
          <li>MIME/magic-byte check; allowed extensions per document kind.</li>
          <li>Encrypted PDF password: max 2 attempts, then 429 rate limit.</li>
          <li>Temp file deleted in `finally` before response; no raw bytes in logs or tracebacks.</li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="logging-monitoring" className="text-sm font-semibold text-hisaab-ink mb-3">Logging & monitoring</h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>Structured logs carry IDs only — no narrations, amounts, counterparties, VPAs, emails, or file content.</li>
          <li>No third-party analytics, session replay, or error trackers on app pages.</li>
          <li>User-visible audit events for uploads, fixes, confirmations, runs, decisions, deletions, and consent.</li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="dependencies-supply-chain" className="text-sm font-semibold text-hisaab-ink mb-3">Dependencies & supply chain</h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>Pinned lockfiles; `pip-audit` and `npm audit` in CI.</li>
          <li>No CDN scripts or fonts; same-origin CSP only.</li>
          <li>No AI in v1 — deterministic rules only.</li>
        </ul>
      </section>

      <Alert tone="success" title="No AI in v1">
        Reconciliation is fully deterministic and rule-based. No large language models or third-party
        AI ever see your financial rows, narrations, or amounts.
      </Alert>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="transparency" className="text-sm font-semibold text-hisaab-ink mb-3">Transparency</h2>
        <p className="text-sm text-hisaab-muted mb-3">
          Every match, open item, fee, and category shows the rule ID and source line. Nothing is
          forced — you accept or reject each suggested group. The Privacy Receipt after each upload
          is generated from live database state.
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="security-contact" className="text-sm font-semibold text-hisaab-ink mb-3">Security contact</h2>
        <p className="text-sm text-hisaab-muted mb-3">
          For security concerns, see `/.well-known/security.txt`. We acknowledge reports within
          72 hours. No bug bounty programme in v1.
        </p>
      </section>

      <p className="text-xs text-hisaab-muted mt-8">
        OWASP ASVS L1-subset self-assessment and friendly external security review are pre-launch
        checklist items. No SOC2, ISO, or third-party penetration test certificate in v1.
      </p>
    </div>
  )
}
