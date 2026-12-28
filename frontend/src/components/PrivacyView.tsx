import { useCallback, useEffect, useState } from 'react'
import { privacySummary, type PrivacySummary } from '../lib/api'
import { Alert } from './ui'

type PrivacyViewProps = {
  csrf: string
  onBack: () => void
}

export default function PrivacyView({ csrf, onBack }: PrivacyViewProps) {
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!csrf) return
    setLoading(true)
    setError(null)
    try {
      const summary = await privacySummary(csrf)
      setPrivacy(summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load privacy summary.')
    } finally {
      setLoading(false)
    }
  }, [csrf])

  useEffect(() => {
    void load()
  }, [load])

  const consentVersion = privacy?.consent.policy_version || '2026-12-27'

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

      <h1 className="text-2xl font-bold text-hisaab-ink mb-2">Privacy notice</h1>
      <p className="text-sm text-hisaab-muted mb-6">
        Version {consentVersion} · Effective immediately · Hisaab (हिसाब)
      </p>

      <nav className="flex flex-wrap gap-4 mb-6 text-xs text-hisaab-muted">
        <a href="#what-hisaab-does" className="text-hisaab-teal-dark hover:underline">
          What Hisaab does
        </a>
        <a href="#what-we-store" className="text-hisaab-teal-dark hover:underline">
          What we store
        </a>
        <a href="#third-party-counterparty-data" className="text-hisaab-teal-dark hover:underline">
          Third-party data
        </a>
        <a href="#how-long-we-keep-your-data" className="text-hisaab-teal-dark hover:underline">
          Retention
        </a>
        <a href="#deleting-your-data" className="text-hisaab-teal-dark hover:underline">
          Deleting your data
        </a>
        <a href="#what-we-never-do" className="text-hisaab-teal-dark hover:underline">
          What we never do
        </a>
        <a href="#your-rights" className="text-hisaab-teal-dark hover:underline">
          Your rights
        </a>
      </nav>

      {error && (
        <div role="alert" className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">
          {error}
        </div>
      )}
      {loading && !privacy && (
        <p className="text-sm text-hisaab-muted">Loading privacy summary…</p>
      )}

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="what-hisaab-does" className="text-sm font-semibold text-hisaab-ink mb-3">
          1. What Hisaab does
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          Hisaab helps you reconcile your bank statement (HDFC) with your Google Pay UPI statement.
          You upload files, we extract and normalise the transactions, match them deterministically,
          and show you every match, open item, and detected bank charge — with the rule and source
          line behind each result.
        </p>
        <p className="text-sm text-hisaab-muted">
          <strong>No bank login, PIN, or OTP.</strong> We only read the file you choose to upload.
        </p>
      </section>

      <Alert tone="success" title="No bank login, PIN, or OTP">
        We only read the file you choose to upload. No credentials are ever requested or stored.
      </Alert>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="what-we-store" className="text-sm font-semibold text-hisaab-ink mb-3">
          2. What we store
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          We store <strong>derived data only</strong> — normalised rows and reconciliation results.
          Your uploaded file is parsed in memory and discarded before the upload response is sent.
          It is never written to persistent storage.
        </p>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2 mb-3">
          <li>
            Account number: stored only as masked last-4 (<code className="text-hisaab-ink">••••7679</code>).
          </li>
          <li>
            Full VPAs, PAN, DOB, phone, and address from statement preambles are not collected.
          </li>
          <li>
            Raw uploaded files are <strong>not retained</strong> and therefore cannot be exported.
          </li>
        </ul>
        {privacy && (
          <div className="mt-4 text-sm text-hisaab-muted">
            <p>Live counts (from your current session):</p>
            <ul className="list-disc list-inside space-y-1 mt-2">
              {Object.entries(privacy.counts).map(([key, value]) => (
                <li key={key}>
                  {key.replace(/_/g, ' ')}: <span className="font-mono text-hisaab-ink">{value}</span>
                </li>
              ))}
            </ul>
          </div>
          )}
      </section>

      <Alert tone="info" title="Raw files are never retained">
        Your uploaded file is parsed in memory and discarded before the upload response is sent. It
        is never written to persistent storage and cannot be exported.
      </Alert>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="third-party-counterparty-data" className="text-sm font-semibold text-hisaab-ink mb-3">
          3. Third-party counterparty data
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          Hisaab stores counterparty names and UPI IDs that appear in <em>your</em> statements.
          Those individuals are not Hisaab users and have not consented to Hisaab processing their
          data. We retain counterparty data only for your session retention period and never
          contact, profile, or share those third parties. If you do not want third-party identifiers
          stored, do not upload statements containing them.
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="how-long-we-keep-your-data" className="text-sm font-semibold text-hisaab-ink mb-3">
          4. How long we keep your data
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          <strong>Private Session (default):</strong> your data carries a 24-hour TTL. Expiry is
          enforced lazily — at the start of each API request, expired sessions and their data are
          purged. There is no scheduled background purge in this version, so on a quiet app expired
          data can remain until the next request. You can end your session earlier at any time.
        </p>
        <p className="text-sm text-hisaab-muted mb-3">
          <strong>Account documents (optional, not available in this release):</strong> expire 30 days
          after upload unless deleted sooner.
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="deleting-your-data" className="text-sm font-semibold text-hisaab-ink mb-3">
          5. Deleting your data
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          You can delete individual documents or all derived data for your session at any time from
          the Privacy centre. Deletion cascades: documents, import rows, transactions, and
          reconciliation results are all removed.
        </p>
        <p className="text-sm text-hisaab-muted mb-3">
          <strong>All your financial data is deleted.</strong> We keep a minimal content-free record
          that a deletion happened (date only — no email, amounts, or names), and purge that record
          after 12 months.
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="what-we-never-do" className="text-sm font-semibold text-hisaab-ink mb-3">
          6. What we never do
        </h2>
        <ul className="list-disc list-inside text-sm text-hisaab-muted space-y-2">
          <li>Ask for or accept bank login credentials, PINs, OTPs, CVV, or netbanking access.</li>
          <li>Keep the raw uploaded file after processing or write it to persistent storage.</li>
          <li>Send financial rows, narrations, amounts, counterparties, or files to AI or third-party analytics.</li>
          <li>Run third-party trackers, session replay, or ad pixels.</li>
          <li>Sell or share your data. The business model is software subscription.</li>
          <li>Claim “bank-grade security”, “we cannot see your data”, or “100% secure”.</li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h2 id="your-rights" className="text-sm font-semibold text-hisaab-ink mb-3">
          7. Your rights
        </h2>
        <p className="text-sm text-hisaab-muted mb-3">
          You can access what we store, correct flagged rows and categories, and erase your data
          (delete document, delete all data). Consent is explicit — no pre-ticked boxes — and you can
          withdraw at any time, which triggers deletion of all your data.
        </p>
      </section>

      <p className="text-xs text-hisaab-muted mt-8">
        Not legal advice. Before public launch, this notice should be reviewed against the Digital
        Personal Data Protection Act, 2023 and applicable rules.
      </p>
    </div>
  )
}
