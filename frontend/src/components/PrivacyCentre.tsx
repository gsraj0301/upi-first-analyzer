import { useState, type FormEvent } from 'react'
import type { AuditEvent, PrivacySummary, SessionState } from '../lib/api'
import { formatDate, formatDateTime, humanize } from '../lib/format'
import {
  CheckCircleIcon,
  ClockIcon,
  FileIcon,
  ReceiptIcon,
  ShieldIcon,
  TrashIcon,
} from './Icons'
import { PageHeading } from './PageHeading'
import { PrivacyReceipt } from './PrivacyReceipt'
import {
  Alert,
  Button,
  Card,
  Dialog,
  Input,
  Skeleton,
  StatusChip,
} from './ui'

type PrivacyCentreProps = {
  privacy: PrivacySummary | null
  auditEvents: AuditEvent[]
  session: SessionState | null
  apiError: string | null
  loading: boolean
  onRefresh: () => void
  onOpenDocument: (documentId: string) => void
  onDeleteDocument: (documentId: string) => void
  onDeleteAll: () => Promise<void>
  onRegister: (email: string, password: string) => Promise<void>
  onLogin: (email: string, password: string) => Promise<void>
  onLogout: () => void
  onDeleteAccount: () => void
}

const COUNT_LABELS: Record<string, string> = {
  documents: 'Documents',
  import_rows: 'Rows kept',
  transactions: 'Payments and transactions',
  reconciliation_runs: 'Reconciliation runs',
  fee_findings: 'Bank charge findings',
  category_rules: 'Saved category rules',
  consents: 'Consent records',
  audit_events: 'Audit events',
}

function PrivacySkeleton() {
  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-10 w-64 max-w-full" />
      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <Skeleton className="h-80 w-full rounded-sheet" />
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-24 w-full rounded-card" />
          ))}
        </div>
      </div>
      <Skeleton className="mt-6 h-40 w-full rounded-card" />
    </div>
  )
}

export default function PrivacyCentre({
  privacy,
  auditEvents,
  session,
  apiError,
  loading,
  onRefresh,
  onOpenDocument,
  onDeleteDocument,
  onDeleteAll,
  onRegister,
  onLogin,
  onLogout,
  onDeleteAccount,
}: PrivacyCentreProps) {
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [formBusy, setFormBusy] = useState<'register' | 'login' | null>(null)

  if (!privacy && loading) return <PrivacySkeleton />

  if (!privacy) {
    return (
      <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
        <PageHeading
          eyebrow="Privacy"
          title="Privacy centre"
          description="Everything Hisaab knows about you, and how to erase it."
        />
        {apiError ? (
          <Alert tone="danger" title="We couldn't load your privacy centre">
            <p>{apiError}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRefresh}>
              Try again
            </Button>
          </Alert>
        ) : (
          <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
            <p className="text-sm text-ink-muted">
              We could not load your privacy details yet.
            </p>
            <Button className="mt-4" onClick={onRefresh}>
              Try again
            </Button>
          </div>
        )}
      </div>
    )
  }

  const latestDoc = privacy.documents.find((doc) => doc.account_masked)
  const dataExpiry = privacy.data_expires_at || privacy.session_expires_at
  const isEmpty =
    privacy.documents.length === 0 &&
    Object.values(privacy.counts).every((value) => value === 0)

  const submitRegister = async (event: FormEvent) => {
    event.preventDefault()
    if (formBusy) return
    setFormBusy('register')
    try {
      await onRegister(regEmail, regPassword)
      setRegEmail('')
      setRegPassword('')
    } finally {
      setFormBusy(null)
    }
  }

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault()
    if (formBusy) return
    setFormBusy('login')
    try {
      await onLogin(loginEmail, loginPassword)
      setLoginEmail('')
      setLoginPassword('')
    } finally {
      setFormBusy(null)
    }
  }

  const confirmDeleteAll = async () => {
    await onDeleteAll()
    setDeleteAllOpen(false)
  }

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Privacy"
        title="Privacy centre"
        description="Everything Hisaab knows about you, and how to erase it. Counts below come from your live session."
      />

      {apiError && (
        <Alert tone="danger" title="Something went wrong" className="mb-6">
          {apiError}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        <div>
          <PrivacyReceipt
            rows={[
              { label: 'Rows kept', value: String(privacy.counts.import_rows ?? 0) },
              { label: 'Transactions', value: String(privacy.counts.transactions ?? 0) },
              { label: 'Original file', value: 'never stored ✓' },
              {
                label: 'Account shown as',
                value: latestDoc?.account_masked ? `••••${latestDoc.account_masked}` : '—',
              },
              {
                label: privacy.data_expires_at ? 'Your data expires' : 'Session expires',
                value: formatDateTime(dataExpiry),
              },
            ]}
            note="Generated from your live session. Expiry is enforced on your next request; there is no scheduled background purge in this version."
            onDelete={() => setDeleteAllOpen(true)}
            deleteLabel="Delete everything now"
          />
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            Your uploaded statement files are never stored. Only the rows needed to check payments
            are kept.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-line bg-white p-4">
            <div className="flex items-center gap-2 text-ink-muted">
              <ShieldIcon className="h-4 w-4 text-brand" />
              <p className="text-xs font-semibold uppercase tracking-[0.12em]">Mode</p>
            </div>
            <p className="mt-2 text-base font-semibold text-ink">
              {privacy.mode === 'account' ? 'Account session' : 'Private session'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {privacy.mode === 'account'
                ? 'Your analysis stays with your account until you delete it.'
                : 'No signup, no email, no password.'}
            </p>
            {privacy.mode !== 'account' && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={loading}
                onClick={onLogout}
              >
                End private session
              </Button>
            )}
          </div>
          <div className="rounded-card border border-line bg-white p-4">
            <div className="flex items-center gap-2 text-ink-muted">
              <ClockIcon className="h-4 w-4 text-brand" />
              <p className="text-xs font-semibold uppercase tracking-[0.12em]">Session expires</p>
            </div>
            <p className="mt-2 text-base font-semibold text-ink tnum">
              {formatDateTime(privacy.session_expires_at)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Ending the session early deletes its data.
            </p>
          </div>
          <div className="rounded-card border border-line bg-white p-4">
            <div className="flex items-center gap-2 text-ink-muted">
              <ClockIcon className="h-4 w-4 text-brand" />
              <p className="text-xs font-semibold uppercase tracking-[0.12em]">
                {privacy.data_expires_at ? 'Data expires' : 'Document retention'}
              </p>
            </div>
            <p className="mt-2 text-base font-semibold text-ink tnum">
              {privacy.data_expires_at
                ? formatDateTime(privacy.data_expires_at)
                : `${privacy.retention.account_retention_days} days after upload`}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {privacy.data_expires_at
                ? `Private sessions last ${privacy.retention.private_session_ttl_hours} hours.`
                : 'Accounts keep documents for this long unless deleted sooner.'}
            </p>
          </div>
          <div className="rounded-card border border-line bg-white p-4">
            <div className="flex items-center gap-2 text-ink-muted">
              <ShieldIcon className="h-4 w-4 text-brand" />
              <p className="text-xs font-semibold uppercase tracking-[0.12em]">Data region</p>
            </div>
            <p className="mt-2 text-base font-semibold text-ink">{privacy.region}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {privacy.subprocessors.map((item) => item.name).join(' · ')}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <ReceiptIcon className="h-5 w-5 text-brand" />
            <h2 className="font-display text-xl font-semibold text-ink">What we store</h2>
          </div>
          <dl className="mt-4 space-y-2.5">
            {Object.entries(privacy.counts).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-3 text-sm">
                <dt className="text-ink-muted">{COUNT_LABELS[key] || humanize(key)}</dt>
                <dd className="font-semibold text-ink tnum">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <FileIcon className="h-5 w-5 text-brand" />
            <h2 className="font-display text-xl font-semibold text-ink">Documents</h2>
          </div>
          {privacy.documents.length === 0 ? (
            <div className="mt-4 rounded-card border border-dashed border-line bg-ruled-paper p-5 text-center">
              <p className="text-sm text-ink-muted">
                {isEmpty
                  ? 'No documents stored yet. Upload a statement to start.'
                  : 'No documents stored right now.'}
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {privacy.documents.map((doc) => (
                <li
                  key={doc.id}
                  className="rounded-card border border-line bg-paper p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {doc.kind === 'bank_statement' ? 'Bank statement' : 'UPI report'} ·{' '}
                        {doc.provider === 'hdfc' ? 'HDFC Bank' : doc.provider === 'gpay' ? 'Google Pay' : humanize(doc.provider)}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">
                        {formatDate(doc.period_start)} – {formatDate(doc.period_end)}
                        {doc.account_masked ? ` · ••••${doc.account_masked}` : ''}
                      </p>
                    </div>
                    <StatusChip
                      tone={doc.status === 'confirmed' ? 'matched' : 'review'}
                      icon={
                        doc.status === 'confirmed' ? (
                          <CheckCircleIcon className="h-3.5 w-3.5" />
                        ) : (
                          <ClockIcon className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {doc.status === 'confirmed' ? 'Confirmed' : 'Waiting for check'}
                    </StatusChip>
                  </div>
                  <p className="mt-2 text-xs text-ink-muted">
                    Uploaded {formatDateTime(doc.created_at)} · expires{' '}
                    {formatDateTime(doc.expires_at)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenDocument(doc.id)}
                    >
                      Open
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => onDeleteDocument(doc.id)}
                    >
                      <TrashIcon className="h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-semibold text-ink">Consent</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Uploading a statement requires your explicit agreement to the privacy notice for that
              policy version. There are no pre-ticked boxes.
            </p>
          </div>
          <StatusChip
            tone={privacy.consent.active ? 'matched' : 'review'}
            icon={
              privacy.consent.active ? (
                <CheckCircleIcon className="h-3.5 w-3.5" />
              ) : (
                <ClockIcon className="h-3.5 w-3.5" />
              )
            }
          >
            {privacy.consent.active ? 'Consent active' : 'No active consent'}
          </StatusChip>
        </div>
        <dl className="mt-4 grid gap-3 rounded-card border border-line bg-paper p-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-ink-muted">Policy version</dt>
            <dd className="mt-1 font-mono text-xs text-ink">{privacy.consent.policy_version}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-ink-muted">Purpose</dt>
            <dd className="mt-1 text-ink">{privacy.consent.purpose}</dd>
          </div>
          {privacy.consent.granted_at && (
            <div>
              <dt className="text-xs text-ink-muted">Granted</dt>
              <dd className="mt-1 text-ink">{formatDateTime(privacy.consent.granted_at)}</dd>
            </div>
          )}
        </dl>
        {privacy.consent_history.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-ink">Consent history</h3>
            <ul className="mt-2 space-y-2">
              {privacy.consent_history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-white px-3 py-2 text-xs text-ink-muted"
                >
                  <span className="font-mono text-ink">{item.policy_version}</span>
                  <span>
                    Granted {formatDateTime(item.granted_at)}
                    {item.withdrawn_at ? ` · withdrawn ${formatDateTime(item.withdrawn_at)}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card className="mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-semibold text-ink">Account</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Accounts are optional. A private session works without signing up. Creating an account
              keeps your analysis beyond the private session so you can sign back in later.
            </p>
          </div>
        </div>

        {privacy.user || session?.user ? (
          <div className="mt-4 rounded-card border border-line bg-paper p-4">
            <p className="text-sm text-ink-muted">Signed in as</p>
            <p className="mt-1 break-all text-base font-semibold text-ink">
              {privacy.user?.email || session?.user?.email}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={onLogout} disabled={loading}>
                Sign out
              </Button>
              <Button variant="destructive" onClick={onDeleteAccount} disabled={loading}>
                Delete account
              </Button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Deleting your account removes the account, its sessions, consent records and all
              financial data.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <form onSubmit={submitRegister} className="space-y-4">
              <div>
                <h3 className="text-base font-semibold text-ink">Create an account</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Keep your current analysis and sign back in later.
                </p>
              </div>
              <Input
                id="reg-email"
                type="email"
                label="Email"
                autoComplete="email"
                value={regEmail}
                onChange={(event) => setRegEmail(event.target.value)}
                required
                disabled={loading || formBusy !== null}
              />
              <Input
                id="reg-password"
                type="password"
                label="Password"
                hint="At least 10 characters. Stored only as a secure hash."
                autoComplete="new-password"
                value={regPassword}
                onChange={(event) => setRegPassword(event.target.value)}
                minLength={10}
                required
                disabled={loading || formBusy !== null}
              />
              <Button
                type="submit"
                variant="secondary"
                loading={formBusy === 'register'}
                disabled={loading || formBusy !== null || !regEmail || !regPassword}
              >
                {formBusy === 'register' ? 'Creating…' : 'Create account'}
              </Button>
            </form>

            <form onSubmit={submitLogin} className="space-y-4 lg:border-l lg:border-line lg:pl-6">
              <div>
                <h3 className="text-base font-semibold text-ink">Sign in</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  Already have an account? Signing in attaches this session to it.
                </p>
              </div>
              <Input
                id="login-email"
                type="email"
                label="Email"
                autoComplete="email"
                value={loginEmail}
                onChange={(event) => setLoginEmail(event.target.value)}
                required
                disabled={loading || formBusy !== null}
              />
              <Input
                id="login-password"
                type="password"
                label="Password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                required
                disabled={loading || formBusy !== null}
              />
              <Button
                type="submit"
                variant="secondary"
                loading={formBusy === 'login'}
                disabled={loading || formBusy !== null || !loginEmail || !loginPassword}
              >
                {formBusy === 'login' ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
          </div>
        )}
      </Card>

      <Card className="mt-6 border-danger/25">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-semibold text-danger">Delete all my data</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              This deletes all documents, rows, transactions, reconciliation runs, findings and
              saved category rules for this session. Your consent record and a minimal audit entry
              are kept.
            </p>
          </div>
          <Button
            variant="destructive"
            onClick={() => setDeleteAllOpen(true)}
            disabled={loading}
          >
            <TrashIcon className="h-4 w-4" />
            Delete all my data
          </Button>
        </div>
      </Card>

      <Card className="mt-6">
        <h2 className="font-display text-xl font-semibold text-ink">Recent activity</h2>
        <p className="mt-1.5 text-sm text-ink-muted">
          A plain audit log of actions in this session. It records actions and IDs, not amounts or
          narrations.
        </p>
        {auditEvents.length === 0 ? (
          <p className="mt-4 text-sm text-ink-muted">No activity recorded yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {auditEvents.map((event) => (
              <li key={event.id} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-ink">{humanize(event.action.replace(/\./g, ' '))}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {humanize(event.entity_type)}
                    {event.entity_id ? ` · ${event.entity_id.slice(0, 8)}…` : ''}
                  </p>
                </div>
                <time className="text-xs text-ink-muted" dateTime={event.created_at}>
                  {formatDateTime(event.created_at)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog
        open={deleteAllOpen}
        onClose={() => {
          if (!loading) setDeleteAllOpen(false)
        }}
        title="Delete all your data?"
        description="This removes all documents, rows, transactions, runs, findings and saved category rules for this session. It cannot be undone."
      >
        <Button variant="outline" disabled={loading} onClick={() => setDeleteAllOpen(false)}>
          Cancel
        </Button>
        <Button variant="danger" loading={loading} onClick={() => void confirmDeleteAll()}>
          Delete everything
        </Button>
      </Dialog>
    </div>
  )
}
