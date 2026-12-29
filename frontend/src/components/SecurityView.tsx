import { Alert } from './ui'
import {
  GITHUB_ISSUES,
  TRUST_LINK_CLASS,
  TrustLayout,
  TrustList,
  TrustSection,
} from './TrustLayout'

type SecurityViewProps = {
  onBack: () => void
}

const TOC = [
  { id: 'architecture', label: 'Architecture' },
  { id: 'authentication-sessions', label: 'Authentication & sessions' },
  { id: 'access-control', label: 'Access control' },
  { id: 'upload-hardening', label: 'Upload hardening' },
  { id: 'logging-monitoring', label: 'Logging & monitoring' },
  { id: 'dependencies-supply-chain', label: 'Dependencies' },
  { id: 'transparency', label: 'Transparency' },
  { id: 'security-contact', label: 'Security contact' },
]

export default function SecurityView({ onBack }: SecurityViewProps) {
  return (
    <TrustLayout
      eyebrow="Trust"
      title="Security"
      meta="Hisaab security baseline · v1"
      toc={TOC}
      onBack={onBack}
      backLabel="Back"
      footnote="OWASP ASVS L1-subset self-assessment and a friendly external security review are pre-launch checklist items. No SOC 2, ISO certificate or third-party penetration test report exists for v1."
    >
      <TrustSection id="architecture" title="Architecture">
        <p>
          Hisaab is a mobile-first web app (React + Vite + Tailwind) with a FastAPI backend (Python
          3.12, SQLAlchemy, Alembic) and a SQLite or PostgreSQL database. Processing is synchronous
          and in-request; raw files are parsed in memory or tmpfs and discarded before the response
          is sent.
        </p>
      </TrustSection>

      <TrustSection id="authentication-sessions" title="Authentication & sessions">
        <TrustList>
          <li>
            Private session (default): no signup, no email, no password. The session cookie is
            HttpOnly, Secure and SameSite=Lax.
          </li>
          <li>Session tokens are at least 256-bit random; the database stores only a SHA-256 hash.</li>
          <li>A CSRF double-submit token is required on all mutating API calls.</li>
          <li>
            Optional account: email and password (at least 10 characters, argon2id hash). Passwords
            are never logged or returned.
          </li>
        </TrustList>
      </TrustSection>

      <TrustSection id="access-control" title="Access control">
        <TrustList>
          <li>Every database query is scoped by owner. Foreign or expired IDs return 404.</li>
          <li>
            Two-owner isolation tests cover documents, rows, runs, groups, decisions, categories and
            privacy endpoints.
          </li>
          <li>There is no admin data browser.</li>
        </TrustList>
      </TrustSection>

      <TrustSection id="upload-hardening" title="Upload hardening">
        <TrustList>
          <li>File size cap: 10 MB; row cap: 5,000; PDF page cap: 200.</li>
          <li>MIME and magic-byte checks, with allowed extensions per document kind.</li>
          <li>Encrypted PDF passwords are limited to 2 attempts, then rate limited.</li>
          <li>
            Temporary files are deleted in a <code className="rounded bg-paper px-1.5 py-0.5 text-xs text-ink">finally</code>{' '}
            block before the response; no raw bytes appear in logs or tracebacks.
          </li>
        </TrustList>
      </TrustSection>

      <TrustSection id="logging-monitoring" title="Logging & monitoring">
        <TrustList>
          <li>
            Structured logs carry IDs only — no narrations, amounts, counterparties, VPAs, emails or
            file content.
          </li>
          <li>No third-party analytics, session replay or error trackers on app pages.</li>
          <li>
            User-visible audit events cover uploads, fixes, confirmations, runs, decisions,
            deletions and consent.
          </li>
        </TrustList>
      </TrustSection>

      <TrustSection id="dependencies-supply-chain" title="Dependencies & supply chain">
        <TrustList>
          <li>Pinned lockfiles; dependency audits run in CI.</li>
          <li>No CDN scripts, fonts or other third-party embeds; same-origin content security policy only.</li>
          <li>No AI in v1 — deterministic rules only.</li>
        </TrustList>
      </TrustSection>

      <Alert tone="success" title="No AI in v1">
        Reconciliation is deterministic and rule-based. No large language models or third-party AI
        see your financial rows, narrations or amounts.
      </Alert>

      <TrustSection id="transparency" title="Transparency">
        <p>
          Every match, open item, fee and category shows the rule ID and original source line.
          Nothing is forced — you accept or reject each suggested group. The Privacy Receipt after
          each upload is generated from live database state.
        </p>
      </TrustSection>

      <TrustSection id="security-contact" title="Security contact">
        <p>
          For security concerns, please open an issue on the{' '}
          <a
            href={GITHUB_ISSUES}
            target="_blank"
            rel="noopener noreferrer"
            className={TRUST_LINK_CLASS}
          >
            GitHub issue tracker
          </a>
          . Please do not include bank statements, account numbers, passwords or other sensitive
          details in a public issue. There is no bug bounty programme in v1.
        </p>
      </TrustSection>
    </TrustLayout>
  )
}
