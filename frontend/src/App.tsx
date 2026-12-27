import { useCallback, useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import LandingPage from './components/LandingPage'
import UploadView from './components/UploadView'
import TermsView from './components/TermsView'
import CategoriesView from './components/CategoriesView'
import DashboardView from './components/DashboardView'
import PrivacyView from './components/PrivacyView'
import ReconcileView from './components/ReconcileView'
import SecurityView from './components/SecurityView'
import {
  ApiError,
  getAudit,
  getDocument,
  getMe,
  listRows,
  loginAccount,
  logout,
  patchRow,
  privacySummary,
  registerAccount,
  startPrivateSession,
  confirmDocument,
  deleteDocument,
  deleteAllData,
  deleteAccount,
  type DocumentRow,
  type IssuesSummary,
  type PrivacySummary,
  type RowCheck,
  type SessionState,
  type DocumentSummary,
  type PrivacyReceipt,
  type AuditEvent,
  type UploadResponse,
} from './lib/api'

type View =
  | 'landing'
  | 'upload'
  | 'preview'
  | 'reconcile'
  | 'dashboard'
  | 'categories'
  | 'privacy'
  | 'privacy-notice'
  | 'security'
  | 'terms'

function expiresLabel(value: string | null) {
  if (!value) return '—'
  return value.replace('T', ' ').replace(/Z$/, ' UTC')
}

function balanceChainBadge(status: string) {
  const config: Record<string, { color: string; bg: string }> = {
    ok: { color: 'text-hisaab-teal', bg: 'bg-hisaab-teal-tint' },
    mismatch: { color: 'text-hisaab-problem', bg: 'bg-hisaab-problem-bg' },
    unverified: { color: 'text-hisaab-amber', bg: 'bg-hisaab-amber-bg' },
    not_applicable: { color: 'text-hisaab-muted', bg: 'bg-hisaab-paper' },
  }
  const style = config[status] || config.not_applicable
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${style.color} ${style.bg}`}>
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export default function App() {
  const [view, setView] = useState<View>('landing')
  const [session, setSession] = useState<SessionState | null>(null)
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [documentId, setDocumentId] = useState<string | null>(null)
  const [documentSummary, setDocumentSummary] = useState<DocumentSummary | null>(null)
  const [rows, setRows] = useState<DocumentRow[]>([])
  const [issues, setIssues] = useState<IssuesSummary>({
    errors: 0,
    warnings: 0,
    flagged_rows: 0,
    total_rows: 0,
    balance_chain: 'not_applicable',
  })
  const [receipt, setReceipt] = useState<PrivacyReceipt | null>(null)
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([])
  const [consentVersion, setConsentVersion] = useState('2026-12-27')
  const [editingRowId, setEditingRowId] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [confirmDeleteRowId, setConfirmDeleteRowId] = useState<string | null>(null)

  const csrf = session?.csrf_token || ''

  const navigate = useCallback((next: string) => setView(next as View), [])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const data = await getMe('')
        if (active) {
          setSession(data)
          setView('upload')
        }
      } catch {
        if (active) setSession(null)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    const timer = setInterval(load, 30 * 1000)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    let active = true
    const loadDocument = async () => {
      if (view !== 'preview' || !documentId || documentSummary?.id === documentId || !session) return
      setLoading(true)
      try {
        const document = await getDocument(documentId, session.csrf_token)
        const rowList = await listRows(documentId, null, session.csrf_token)
        if (active) {
          setDocumentSummary(document.document)
          setRows(rowList.rows)
          setIssues(document.issues_summary)
        }
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not reload document.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadDocument()
    return () => {
      active = false
    }
  }, [view, documentId, documentSummary, session])

  const startPrivate = useCallback(async () => {
    setLoading(true)
    setApiError(null)
    try {
      const data = await startPrivateSession('')
      setSession(data)
      setView('upload')
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not start a private session. Try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleUploaded = useCallback((response: UploadResponse) => {
    setDocumentId(response.document.id)
    setDocumentSummary(response.document)
    setRows(response.rows)
    setIssues(response.issues_summary)
    setReceipt(response.privacy_receipt)
    setView('preview')
  }, [])

  const handleSaveRow = useCallback(
    async (rowId: string) => {
      if (!documentId || !session) return
      setLoading(true)
      try {
        const response = await patchRow(documentId, rowId, { cells: edits }, session.csrf_token)
        const rowList = await listRows(documentId, null, session.csrf_token)
        setDocumentSummary(response.document)
        setRows(rowList.rows)
        setIssues(response.issues_summary)
        setEditingRowId(null)
        setEdits({})
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not save row.')
      } finally {
        setLoading(false)
      }
    },
    [documentId, session, edits]
  )

  const handleSkipRow = useCallback(
    async (rowId: string) => {
      if (!documentId || !session) return
      setLoading(true)
      try {
        const response = await patchRow(documentId, rowId, { status: 'skipped' }, session.csrf_token)
        const rowList = await listRows(documentId, null, session.csrf_token)
        setDocumentSummary(response.document)
        setRows(rowList.rows)
        setIssues(response.issues_summary)
        setConfirmDeleteRowId(null)
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not skip row.')
      } finally {
        setLoading(false)
      }
    },
    [documentId, session]
  )

  const handleConfirm = useCallback(async () => {
    if (!documentId || !session) return
    if (issues.errors > 0) return
    setLoading(true)
    try {
      const response = await confirmDocument(documentId, session.csrf_token)
      const rowList = await listRows(documentId, null, session.csrf_token)
      setDocumentSummary(response.document)
      setRows(rowList.rows)
      setIssues(response.issues_summary)
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not confirm document.')
    } finally {
      setLoading(false)
    }
  }, [documentId, session, issues.errors])

  const handleDeleteDocument = useCallback(
    async (targetId?: string) => {
      const id = targetId || documentId
      if (!id || !session) return
      if (!window.confirm('Delete this document and its derived rows?')) return
      setLoading(true)
      try {
        await deleteDocument(id, session.csrf_token)
        setDocumentId(null)
        setDocumentSummary(null)
        setRows([])
        setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
        setReceipt(null)
        setView('upload')
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not delete document.')
      } finally {
        setLoading(false)
      }
    },
    [documentId, session]
  )

  const loadPrivacy = useCallback(async () => {
    if (!session) return
    setLoading(true)
    try {
      const summary = await privacySummary(session.csrf_token)
      setPrivacy(summary)
      setConsentVersion(summary.consent.policy_version)
      try {
        const audit = await getAudit(session.csrf_token, 50)
        setAuditEvents(audit.events)
      } catch {
        setAuditEvents([])
      }
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not load privacy summary.')
    } finally {
      setLoading(false)
    }
  }, [session])

  const handleDeleteAll = useCallback(async () => {
    if (!session) return
    if (
      !window.confirm(
        'Delete all derived data for this session? Account credentials (if any) and consent records are kept.'
      )
    )
    return
    setLoading(true)
    try {
      await deleteAllData(session.csrf_token)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      await loadPrivacy()
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not delete data.')
    } finally {
      setLoading(false)
    }
  }, [session, loadPrivacy])

  const handleRegister = useCallback(
    async (email: string, password: string) => {
      setLoading(true)
      setApiError(null)
      try {
        const data = await registerAccount(email, password, session?.csrf_token || '')
        setSession(data)
        setView('privacy')
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not create account.')
      } finally {
        setLoading(false)
      }
    },
    [session]
  )

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      setLoading(true)
      setApiError(null)
      try {
        const data = await loginAccount(email, password, session?.csrf_token || '')
        setSession(data)
        setView('privacy')
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not sign in.')
      } finally {
        setLoading(false)
      }
    },
    [session]
  )

  const handleLogout = useCallback(async () => {
    if (!session) return
    setLoading(true)
    try {
      await logout(session.csrf_token)
      setSession(null)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      setPrivacy(null)
      setView('landing')
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not sign out.')
    } finally {
      setLoading(false)
    }
  }, [session])

  const handleDeleteAccount = useCallback(async () => {
    const password = window.prompt('Type your password to delete your account and all data.')
    if (!password) return
    setLoading(true)
    try {
      await deleteAccount(password, session?.csrf_token || '')
      setSession(null)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      setPrivacy(null)
      setView('landing')
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Could not delete account.')
    } finally {
      setLoading(false)
    }
  }, [session])

  const trustBack = session ? 'privacy' : 'landing'

  if (loading && !session) {
    return (
      <main className="flex min-h-screen flex-col bg-hisaab-paper text-hisaab-ink">
        <Navbar session={null} currentView="landing" onNavigate={navigate} onStartPrivate={startPrivate} onLogout={handleLogout} />
        <div className="flex flex-1 items-center justify-center p-6">
          <p className="animate-pulse text-sm text-hisaab-muted">Starting your private session…</p>
        </div>
        <Footer onNavigate={navigate} />
      </main>
    )
  }

  return (
    <main className="flex min-h-screen flex-col bg-hisaab-paper text-hisaab-ink">
      <Navbar
        session={session}
        currentView={view}
        onNavigate={navigate}
        onStartPrivate={startPrivate}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {view === 'landing' && !session && (
          <LandingPage onStartPrivate={startPrivate} apiError={apiError} loading={loading} />
        )}

        {session && view === 'upload' && (
          <UploadView
            csrf={csrf}
            consentVersion={consentVersion}
            onUploaded={handleUploaded}
            onNavigate={navigate}
          />
        )}

        {session && view === 'preview' && documentSummary && (
          <PreviewContent
            documentSummary={documentSummary}
            issues={issues}
            rows={rows}
            receipt={receipt}
            apiError={apiError}
            expiresLabel={expiresLabel}
            balanceChainBadge={balanceChainBadge}
            setEditingRowId={setEditingRowId}
            setEdits={setEdits}
            setConfirmDeleteRowId={setConfirmDeleteRowId}
            confirmDeleteRowId={confirmDeleteRowId}
            editingRowId={editingRowId}
            edits={edits}
            loading={loading}
            handleSaveRow={handleSaveRow}
            handleSkipRow={handleSkipRow}
            handleConfirm={handleConfirm}
            handleDeleteDocument={handleDeleteDocument}
            setView={navigate}
          />
        )}

        {session && view === 'reconcile' && <ReconcileView csrf={csrf} />}

        {session && view === 'dashboard' && <DashboardView csrf={csrf} onNavigate={navigate} />}

        {session && view === 'categories' && <CategoriesView csrf={csrf} />}

        {session && view === 'privacy' && (
          <PrivacyCentre
            privacy={privacy}
            apiError={apiError}
            expiresLabel={expiresLabel}
            session={session}
            setDocumentId={setDocumentId}
            handleDeleteDocument={handleDeleteDocument}
            handleDeleteAll={handleDeleteAll}
            loading={loading}
            handleRegister={handleRegister}
            handleLogin={handleLogin}
            handleLogout={handleLogout}
            handleDeleteAccount={handleDeleteAccount}
            auditEvents={auditEvents}
            setView={navigate}
          />
        )}

        {view === 'privacy-notice' && <PrivacyView csrf={csrf} onBack={() => navigate(trustBack)} />}

        {view === 'security' && <SecurityView onBack={() => navigate(trustBack)} />}

        {view === 'terms' && <TermsView onBack={() => navigate(trustBack)} />}
      </div>

      <Footer onNavigate={navigate} />
    </main>
  )
}

function PreviewContent({
  documentSummary,
  issues,
  rows,
  receipt,
  apiError,
  expiresLabel,
  balanceChainBadge,
  setEditingRowId,
  setEdits,
  setConfirmDeleteRowId,
  confirmDeleteRowId,
  editingRowId,
  edits,
  loading,
  handleSaveRow,
  handleSkipRow,
  handleConfirm,
  handleDeleteDocument,
  setView,
}: {
  documentSummary: DocumentSummary
  issues: IssuesSummary
  rows: DocumentRow[]
  receipt: PrivacyReceipt | null
  apiError: string | null
  expiresLabel: (v: string | null) => string
  balanceChainBadge: (s: string) => JSX.Element
  setEditingRowId: (v: string | null) => void
  setEdits: (v: Record<string, string>) => void
  setConfirmDeleteRowId: (v: string | null) => void
  confirmDeleteRowId: string | null
  editingRowId: string | null
  edits: Record<string, string>
  loading: boolean
  handleSaveRow: (rowId: string) => void
  handleSkipRow: (rowId: string) => void
  handleConfirm: () => void
  handleDeleteDocument: (targetId?: string) => void
  setView: (view: string) => void
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Review &amp; fix rows</h1>
          <p className="mt-1 text-sm text-hisaab-muted">
            Flagged rows appear first. Fix cells or skip rows, then confirm.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-md bg-hisaab-paper px-2 py-0.5 font-mono text-xs text-hisaab-muted">
            {documentSummary.provider}
          </span>
          <span className="rounded-md bg-hisaab-paper px-2 py-0.5 font-mono text-xs text-hisaab-muted">
            {documentSummary.period_start} to {documentSummary.period_end}
          </span>
          <span className="rounded-md bg-hisaab-paper px-2 py-0.5 font-mono text-xs text-hisaab-muted">
            ••••{documentSummary.account_masked || '—'}
          </span>
          {balanceChainBadge(issues.balance_chain)}
        </div>
      </div>
      <div className="mb-4 text-sm">
        <span className="font-medium tabular-nums">{issues.total_rows} rows</span>{' · '}
        <span className={`tabular-nums ${issues.flagged_rows ? 'text-hisaab-problem' : 'text-hisaab-muted'}`}>
          {issues.flagged_rows} flagged
        </span>{' · '}
        <span className={`tabular-nums ${issues.errors ? 'text-hisaab-problem' : 'text-hisaab-teal'}`}>
          {issues.errors} error{issues.errors !== 1 ? 's' : ''} to fix{' · '}
        </span>
        <span className={`tabular-nums ${issues.warnings ? 'text-hisaab-amber' : 'text-hisaab-muted'}`}>
          {issues.warnings} warning{issues.warnings !== 1 ? 's' : ''}
        </span>
      </div>
      {apiError && (
        <div role="alert" className="mb-4 rounded-card bg-hisaab-problem-bg p-3 text-sm text-hisaab-problem">
          {apiError}
        </div>
      )}
      <div className="space-y-3">
        {rows.map((row) => (
          <article
            key={row.id}
            className={`rounded-card border p-4 ${
              row.status === 'flagged'
                ? 'border-hisaab-amber/30 bg-hisaab-amber-bg/40'
                : 'border-hisaab-border bg-white'
            }`}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                  row.status === 'flagged'
                    ? 'bg-hisaab-amber-bg text-hisaab-amber'
                    : 'bg-hisaab-teal-tint text-hisaab-teal-dark'
                }`}
              >
                Row {row.ordinal} · {row.status}
              </span>
              {documentSummary.status === 'confirmed' && (
                <span className="rounded-md bg-hisaab-paper px-2 py-0.5 text-xs text-hisaab-muted">
                  Confirmed
                </span>
              )}
            </div>
            {row.checks.length > 0 && (
              <div className="mb-3 space-y-1">
                {row.checks.map((check: RowCheck, index) => (
                  <div
                    key={index}
                    className={`rounded-control border px-2.5 py-1.5 text-xs ${
                      check.severity === 'error'
                        ? 'border-hisaab-problem/20 bg-hisaab-problem-bg text-hisaab-problem'
                        : 'border-hisaab-amber/20 bg-hisaab-amber-bg text-hisaab-amber'
                    }`}
                  >
                    <span className="font-bold">{check.rule_id}/{check.code}:</span>{' '}
                    {check.message}
                    {check.fields.length > 0 && (
                      <span className="ml-1 text-[10px] opacity-70">({check.fields.join(', ')})</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1.5">
              {Object.entries(row.cells).map(([key, value]) => (
                <div key={key} className="text-sm">
                  <span className="text-hisaab-muted">{key}</span>{': '}
                  {editingRowId === row.id ? (
                    <input
                      value={edits[key] ?? value}
                      onChange={(e) => setEdits({ ...edits, [key]: e.target.value })}
                      className="h-8 rounded-control border border-hisaab-border bg-white px-2 text-sm"
                    />
                  ) : (
                    <span className="break-words">{value}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {editingRowId === row.id ? (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleSaveRow(row.id)}
                    className="rounded-control bg-hisaab-teal px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRowId(null)
                      setEdits({})
                    }}
                    className="rounded-control border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink transition-colors duration-150 hover:bg-hisaab-paper"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {row.status === 'flagged' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRowId(row.id)
                        setEdits(row.cells)
                      }}
                      className="rounded-control bg-hisaab-amber-bg px-3 py-1.5 text-xs font-semibold text-hisaab-amber transition-colors duration-150 hover:brightness-95"
                    >
                      Fix row
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading || documentSummary.status === 'confirmed'}
                    onClick={() => setConfirmDeleteRowId(row.id)}
                    className="rounded-control border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink transition-colors duration-150 hover:bg-hisaab-paper disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Skip row
                  </button>
                </>
              )}
            </div>
            {confirmDeleteRowId === row.id && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-control bg-hisaab-paper p-2.5">
                <p className="text-xs text-hisaab-muted">Skip this row? It will be excluded from transactions.</p>
                <button
                  type="button"
                  onClick={() => handleSkipRow(row.id)}
                  className="rounded-control bg-hisaab-problem-bg px-3 py-1.5 text-xs font-semibold text-hisaab-problem transition-colors duration-150 hover:brightness-95"
                >
                  Yes, skip
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRowId(null)}
                  className="rounded-control border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink transition-colors duration-150 hover:bg-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setView('privacy')}
          className="rounded-control border border-hisaab-border px-3 py-2 text-sm font-semibold text-hisaab-ink transition-colors duration-150 hover:bg-white"
        >
          Privacy centre
        </button>
        <button
          type="button"
          disabled={loading || issues.errors > 0 || documentSummary.status === 'confirmed'}
          onClick={handleConfirm}
          className="rounded-control bg-hisaab-teal px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
        >
          {loading
            ? 'Confirming…'
            : issues.errors > 0
              ? `Fix ${issues.errors} error${issues.errors !== 1 ? 's' : ''} first`
              : 'Confirm document'}
        </button>
        <button
          type="button"
          disabled={loading || !documentSummary.id}
          onClick={() => handleDeleteDocument()}
          className="rounded-control border border-hisaab-border px-3 py-2 text-sm font-semibold text-hisaab-problem transition-colors duration-150 hover:bg-hisaab-problem-bg disabled:cursor-not-allowed disabled:opacity-50"
        >
          Delete document
        </button>
      </div>
      {receipt && (
        <section className="mt-8 rounded-card border border-hisaab-border bg-white p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-hisaab-ink">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-hisaab-teal-tint text-hisaab-teal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
            Privacy Receipt
          </h2>
          <dl className="mt-3 space-y-1.5 text-sm text-hisaab-muted">
            <div className="flex justify-between gap-3">
              <dt>File</dt>
              <dd className="text-right">
                {receipt.file.kind} · {receipt.file.provider} · {receipt.file.size_kb} KB
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Read</dt>
              <dd className="text-right tabular-nums">
                {receipt.read.rows} rows
                {receipt.read.period_start ? ` (${receipt.read.period_start} to ${receipt.read.period_end})` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Stored</dt>
              <dd className="text-right tabular-nums">
                {receipt.stored.documents} document, {receipt.stored.import_rows} rows, {receipt.stored.transactions} transactions
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Not stored</dt>
              <dd className="max-w-xs text-right">{receipt.not_stored.join(', ')}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Expires</dt>
              <dd className="text-right">{expiresLabel(receipt.expires_at)}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  )
}

function PrivacyCentre({
  privacy,
  apiError,
  expiresLabel,
  session,
  setDocumentId,
  handleDeleteDocument,
  handleDeleteAll,
  loading,
  handleRegister,
  handleLogin,
  handleLogout,
  handleDeleteAccount,
  auditEvents,
  setView,
}: {
  privacy: PrivacySummary | null
  apiError: string | null
  expiresLabel: (v: string | null) => string
  session: SessionState | null
  setDocumentId: (v: string | null) => void
  handleDeleteDocument: (targetId?: string) => void
  handleDeleteAll: () => void
  loading: boolean
  handleRegister: (email: string, password: string) => void
  handleLogin: (email: string, password: string) => void
  handleLogout: () => void
  handleDeleteAccount: () => void
  auditEvents: AuditEvent[]
  setView: (view: string) => void
}) {
  if (!privacy) return null

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight text-hisaab-ink">Privacy centre</h1>
      <p className="mt-1 text-sm text-hisaab-muted">
        Everything Hisaab knows about you, and how to erase it.
      </p>
      {apiError && (
        <div role="alert" className="mt-4 rounded-card bg-hisaab-problem-bg p-3 text-sm text-hisaab-problem">
          {apiError}
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-card border border-hisaab-border bg-white p-4">
          <p className="text-xs text-hisaab-muted">Mode</p>
          <p className="mt-1 text-sm font-medium capitalize text-hisaab-ink">{privacy.mode}</p>
        </div>
        <div className="rounded-card border border-hisaab-border bg-white p-4">
          <p className="text-xs text-hisaab-muted">Session expires</p>
          <p className="mt-1 text-sm font-medium text-hisaab-ink">{expiresLabel(privacy.session_expires_at)}</p>
        </div>
        <div className="rounded-card border border-hisaab-border bg-white p-4">
          <p className="text-xs text-hisaab-muted">Data region</p>
          <p className="mt-1 text-sm font-medium text-hisaab-ink">{privacy.region}</p>
        </div>
        <div className="rounded-card border border-hisaab-border bg-white p-4">
          <p className="text-xs text-hisaab-muted">Private session TTL</p>
          <p className="mt-1 text-sm font-medium tabular-nums text-hisaab-ink">
            {privacy.retention.private_session_ttl_hours} hours
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-card border border-hisaab-border bg-white p-5">
        <h2 className="text-sm font-semibold text-hisaab-ink">What we store</h2>
        <dl className="mt-3 space-y-2 text-sm text-hisaab-muted">
          {Object.entries(privacy.counts).map(([key, value]) => (
            <div key={key} className="flex justify-between gap-3">
              <dt className="capitalize">{key.replace(/_/g, ' ')}</dt>
              <dd className="font-mono tabular-nums text-hisaab-ink">{String(value)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 rounded-card border border-hisaab-border bg-white p-5">
        <h2 className="text-sm font-semibold text-hisaab-ink">Consent</h2>
        <p className="mt-2 text-sm text-hisaab-muted">
          Policy version: <span className="font-mono text-hisaab-ink">{privacy.consent.policy_version}</span> —{' '}
          {privacy.consent.purpose}
        </p>
        <p className="mt-1 text-sm text-hisaab-muted">
          Active:{' '}
          <span className={privacy.consent.active ? 'font-semibold text-hisaab-teal' : 'font-semibold text-hisaab-problem'}>
            {privacy.consent.active ? 'Yes' : 'No'}
          </span>{' '}
          {privacy.consent.granted_at && `(granted ${expiresLabel(privacy.consent.granted_at)})`}
        </p>
      </div>

      <div className="mt-4 rounded-card border border-hisaab-border bg-white p-5">
        <h2 className="text-sm font-semibold text-hisaab-ink">Documents</h2>
        <div className="mt-3 space-y-2">
          {privacy.documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center gap-2 border-b border-hisaab-border/60 pb-2 text-sm last:border-0 last:pb-0"
            >
              <span className="max-w-xs truncate font-medium text-hisaab-ink">{doc.id.slice(0, 8)}…</span>
              <span className="text-hisaab-muted">
                {doc.kind} · {doc.provider}
              </span>
              <span className="text-hisaab-muted tabular-nums">{doc.account_masked || '—'}</span>
              <span className="text-hisaab-muted">{expiresLabel(doc.expires_at)}</span>
              <button
                type="button"
                onClick={() => {
                  setDocumentId(doc.id)
                  setView('preview')
                }}
                className="rounded-control text-xs font-semibold text-hisaab-teal-dark transition-colors duration-150 hover:underline"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocumentId(doc.id)
                  handleDeleteDocument(doc.id)
                }}
                className="rounded-control text-xs font-semibold text-hisaab-problem transition-colors duration-150 hover:underline"
              >
                Delete
              </button>
            </div>
          ))}
          {privacy.documents.length === 0 && <p className="text-sm text-hisaab-muted">No documents.</p>}
        </div>
      </div>

      <div className="mt-4 rounded-card border border-hisaab-problem/20 bg-hisaab-problem-bg/50 p-5">
        <h2 className="text-sm font-semibold text-hisaab-problem">Delete everything</h2>
        <p className="mt-1.5 text-sm text-hisaab-problem/90">
          This deletes all documents, rows, and transactions for this session. Account credentials (if
          you created one) and consent records are kept.
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={handleDeleteAll}
          className="mt-3 rounded-control bg-hisaab-problem px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:brightness-95 disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
        >
          {loading ? 'Deleting…' : 'Delete all my data'}
        </button>
      </div>

      <div className="mt-4 rounded-card border border-hisaab-border bg-white p-5">
        <h2 className="text-sm font-semibold text-hisaab-ink">Account</h2>
        {session && session.user ? (
          <>
            <p className="mt-2 text-sm text-hisaab-muted">
              Signed in as <span className="font-mono text-hisaab-ink">{session.user.email}</span>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-control border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem transition-colors duration-150 hover:bg-hisaab-problem-bg"
              >
                Sign out
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="rounded-control border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem transition-colors duration-150 hover:bg-hisaab-problem-bg"
              >
                Delete account
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-hisaab-muted">
              Keep your analysis beyond the session by creating an account.
            </p>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-hisaab-muted">Email</label>
                <input
                  id="reg-email"
                  type="email"
                  className="h-10 w-full rounded-control border border-hisaab-border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-hisaab-muted">
                  Password (at least 10 characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  className="h-10 w-full rounded-control border border-hisaab-border bg-white px-3 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  const email = (document.getElementById('reg-email') as HTMLInputElement | null)?.value || ''
                  const password = (document.getElementById('reg-password') as HTMLInputElement | null)?.value || ''
                  handleRegister(email, password)
                }}
                className="w-full rounded-control bg-hisaab-teal px-3 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
              >
                {loading ? 'Creating…' : 'Create account'}
              </button>
            </div>
            <p className="mt-3 text-xs text-hisaab-muted">
              Already have an account? Signing in attaches a new session to your existing account.
            </p>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-hisaab-muted">Email</label>
                <input
                  id="login-email"
                  type="email"
                  className="h-10 w-full rounded-control border border-hisaab-border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-hisaab-muted">Password</label>
                <input
                  id="login-password"
                  type="password"
                  className="h-10 w-full rounded-control border border-hisaab-border bg-white px-3 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  const email = (document.getElementById('login-email') as HTMLInputElement | null)?.value || ''
                  const password = (document.getElementById('login-password') as HTMLInputElement | null)?.value || ''
                  handleLogin(email, password)
                }}
                className="w-full rounded-control bg-hisaab-teal px-3 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
              >
                {loading ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="mt-4 rounded-card border border-hisaab-border bg-white p-5">
        <h2 className="text-sm font-semibold text-hisaab-ink">Recent audit events</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm text-hisaab-muted">
            <thead>
              <tr className="border-b border-hisaab-border">
                <th className="pb-2 text-left font-medium">Time</th>
                <th className="pb-2 text-left font-medium">Action</th>
                <th className="pb-2 text-left font-medium">Entity</th>
                <th className="pb-2 text-left font-medium">ID</th>
              </tr>
            </thead>
            <tbody>
              {auditEvents.length > 0 ? (
                auditEvents.map((event) => (
                  <tr key={event.id} className="border-b border-hisaab-border/60">
                    <td className="p-2">{event.created_at}</td>
                    <td className="p-2 font-mono text-xs">{event.action}</td>
                    <td className="p-2">{event.entity_type}</td>
                    <td className="p-2">{event.entity_id ?? '—'}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="p-2 text-sm text-hisaab-muted">
                    No audit events yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
