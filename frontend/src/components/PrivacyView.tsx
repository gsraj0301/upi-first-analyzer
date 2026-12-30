import { useCallback, useEffect, useState } from 'react'
import { privacySummary, type PrivacySummary } from '../lib/api'
import { formatDateTime, humanize } from '../lib/format'
import { Alert, Skeleton } from './ui'
import {
  GITHUB_ISSUES,
  TRUST_LINK_CLASS,
  TrustLayout,
  TrustList,
  TrustSection,
} from './TrustLayout'

type PrivacyViewProps = {
  csrf: string
  onBack: () => void
}

const COUNT_LABELS: Record<string, string> = {
  documents: 'Documents kept',
  import_rows: 'Rows kept',
  transactions: 'Payments and transactions',
  reconciliation_runs: 'Reconciliation runs',
  fee_findings: 'Bank charge findings',
  category_rules: 'Saved category rules',
  consents: 'Consent records',
  audit_events: 'Audit events',
}

const TOC = [
  { id: 'what-hisaab-does', label: 'What Hisaab does' },
  { id: 'what-we-store', label: 'What we store' },
  { id: 'third-party-counterparty-data', label: 'Third-party data' },
  { id: 'how-long-we-keep-your-data', label: 'How long we keep it' },
  { id: 'deleting-your-data', label: 'Deleting your data' },
  { id: 'what-we-never-do', label: 'What we never do' },
  { id: 'your-rights', label: 'Your rights' },
  { id: 'contact', label: 'Contact' },
]

export default function PrivacyView({ csrf, onBack }: PrivacyViewProps) {
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!csrf) {
      setPrivacy(null)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const summary = await privacySummary(csrf)
      setPrivacy(summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not load your privacy summary.')
    } finally {
      setLoading(false)
    }
  }, [csrf])

  useEffect(() => {
    void load()
  }, [load])

  const consentVersion = privacy?.consent.policy_version || '2026-12-27'

  return (
    <TrustLayout
      eyebrow="Trust"
      title="Privacy notice"
      meta={`Version ${consentVersion} · Effective 27 Dec 2026 · Hisaab (हिसाब)`}
      toc={TOC}
      onBack={onBack}
      backLabel="Back"
      footnote="Not legal advice. Before public launch, this notice and the consent text should be reviewed against the Digital Personal Data Protection Act, 2023 and the rules and notifications in force at that time."
    >
      {error && (
        <Alert tone="danger" title="We couldn't load your live summary">
          {error}
        </Alert>
      )}

      <TrustSection id="what-hisaab-does" title="1. What Hisaab does">
        <p>
          Hisaab helps you reconcile an HDFC bank statement with a Google Pay UPI report. You upload
          the files, we extract and normalise the rows, match them with deterministic rules, and
          show every match, difference and detected bank charge — with the rule and original line
          behind each result.
        </p>
        <Alert tone="success" title="No bank login, PIN or OTP">
          We only read the file you choose to upload. No bank credentials are ever requested or
          stored.
        </Alert>
      </TrustSection>

      <TrustSection id="what-we-store" title="2. What we store">
        <p>
          We store <strong>derived data only</strong> — normalised rows, transactions and results.
          Your uploaded file is parsed in memory and deleted before the upload response is sent. It
          is never written to persistent storage.
        </p>
        <TrustList>
          <li>
            Account number: stored only as the masked last four digits (for example{' '}
            <code className="rounded bg-paper px-1.5 py-0.5 text-xs text-ink">••••7679</code>) and a
            keyed hash used for duplicate and account matching.
          </li>
          <li>Full VPAs, PAN, date of birth, phone number and address from statement headers are not collected.</li>
          <li>Raw uploaded files are never retained and therefore cannot be exported.</li>
          <li>Payment narrations and counterparties from your own statements are kept for your session or account retention period.</li>
        </TrustList>
        {csrf && loading && !privacy && (
          <div className="space-y-2 pt-2" aria-live="polite">
            <p className="text-xs text-ink-muted">Loading live counts…</p>
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-40" />
          </div>
        )}
        {privacy && (
          <div className="rounded-card border border-line bg-paper p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Live counts from your current session
            </p>
            <dl className="mt-3 space-y-2">
              {Object.entries(privacy.counts).map(([key, value]) => (
                <div key={key} className="flex items-center justify-between gap-3 text-sm">
                  <dt className="text-ink-muted">{COUNT_LABELS[key] || humanize(key)}</dt>
                  <dd className="font-semibold text-ink tnum">{value}</dd>
                </div>
              ))}
            </dl>
            {privacy.data_expires_at && (
              <p className="mt-3 border-t border-line pt-3 text-xs text-ink-muted">
                Your private session data expires {formatDateTime(privacy.data_expires_at)}.
              </p>
            )}
          </div>
        )}
      </TrustSection>

      <TrustSection id="third-party-counterparty-data" title="3. Third-party counterparty data">
        <p>
          Hisaab stores counterparty names and UPI IDs that appear in <em>your</em> statements. Those
          people are not Hisaab users and have not consented to Hisaab processing their data. We
          keep counterparty data only for your session or account retention period and never
          contact, profile or share those third parties. If you do not want third-party identifiers
          stored, please do not upload statements containing them.
        </p>
      </TrustSection>

      <TrustSection id="how-long-we-keep-your-data" title="4. How long we keep your data">
        <p>
          <strong>Private session (default):</strong> your data has a 24-hour time limit. Expiry is
          enforced lazily — at the start of each API request, expired sessions and their data are
          removed. There is no scheduled background purge in this version, so on a quiet app expired
          data can remain until the next request. You can end the session earlier at any time.
        </p>
        <p>
          <strong>Account documents (optional):</strong> documents and their derived rows expire 30
          days after upload unless you delete them sooner. Saved category rules stay until you delete
          the rule or the account.
        </p>
        {privacy && (
          <p className="text-xs text-ink-muted">
            Current configuration: private session {privacy.retention.private_session_ttl_hours}{' '}
            hours; account documents {privacy.retention.account_retention_days} days; account
            session {privacy.retention.account_session_ttl_days} days. Region: {privacy.region}.
          </p>
        )}
      </TrustSection>

      <TrustSection id="deleting-your-data" title="5. Deleting your data">
        <p>
          You can delete an individual document or all derived data for your session at any time
          from the Privacy centre. Deletion cascades: documents, import rows, transactions and
          reconciliation results built from them are removed.
        </p>
        <p>
          <strong>Delete all data</strong> removes documents, rows, transactions, runs, findings and
          saved category rules. Your consent record and a minimal audit entry (counts only — no
          amounts, names or email) are kept. Deleting an account removes the user record, sessions,
          consent records and all financial data.
        </p>
      </TrustSection>

      <TrustSection id="what-we-never-do" title="6. What we never do">
        <TrustList>
          <li>Ask for or accept bank login credentials, PINs, OTPs, CVV or netbanking access.</li>
          <li>Keep the uploaded file after processing or write it to persistent storage.</li>
          <li>
            Send financial rows, narrations, amounts, counterparties or files to AI or third-party
            analytics. This version uses deterministic rules only.
          </li>
          <li>Run third-party trackers, session replay or advertising pixels.</li>
          <li>Sell or share your data.</li>
          <li>Claim “bank-grade security”, “we cannot see your data” or “100% secure”.</li>
        </TrustList>
      </TrustSection>

      <TrustSection id="your-rights" title="7. Your rights">
        <p>
          You can see what we store, correct flagged rows and categories, and erase your data
          (delete a document, delete all data, or delete your account). Consent is explicit — there
          are no pre-ticked boxes — and you can withdraw it at any time by ending the session or
          deleting your data.
        </p>
      </TrustSection>

      <TrustSection id="contact" title="8. Contact">
        <p>
          Hisaab is an independent project made by Raj G man. For privacy questions or issues, please
          use the{' '}
          <a
            href={GITHUB_ISSUES}
            target="_blank"
            rel="noopener noreferrer"
            className={TRUST_LINK_CLASS}
          >
            GitHub issue tracker
          </a>
          . Do not include bank statements, account numbers or other sensitive details in a public
          issue.
        </p>
        {privacy && privacy.subprocessors.length > 0 && (
          <div className="rounded-card border border-line bg-paper p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Where your data is processed
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {privacy.subprocessors.map((item) => (
                <li key={item.name}>
                  <span className="font-medium text-ink">{item.name}</span> — {item.purpose},{' '}
                  {item.region}
                </li>
              ))}
            </ul>
          </div>
        )}
      </TrustSection>
    </TrustLayout>
  )
}
