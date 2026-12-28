import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Dialog,
  Input,
  Spinner,
  useToast,
} from './components/ui'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import LandingPage from './components/LandingPage'
import UploadView from './components/UploadView'
import TermsView from './components/TermsView'
import CategoriesView from './components/CategoriesView'
import DashboardView from './components/DashboardView'
import PrivacyView from './components/PrivacyView'
import SecurityView from './components/SecurityView'
import ReconcileView from './components/ReconcileView'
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
import { formatDate, capitalize } from './lib/format'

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

const BALANCE_BADGE_CONFIG: Record<string, { color: string; bg: string }> = {
  ok: { color: 'text-success', bg: 'bg-success-tint' },
  mismatch: { color: 'text-danger', bg: 'bg-danger-tint' },
  unverified: { color: 'text-warning', bg: 'bg-warning-tint' },
  not_applicable: { color: 'text-muted', bg: 'bg-surface' },
}

function balanceChainBadge(status: string) {
  const style = BALANCE_BADGE_CONFIG[status] || BALANCE_BADGE_CONFIG.not_applicable
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${style.color} ${style.bg}`}>
      {capitalize(status.replace(/_/g, ' '))}
    </span>
  )
}

export default function App() {
  const { show } = useToast()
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
  // Dialog state (replaces window.confirm / window.prompt)
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<string | null>(null)
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('')
  const [deleteAccountDialog, setDeleteAccountDialog] = useState(false)

  const csrf = session?.csrf_token || ''

  const sessionRef = useRef<SessionState | null>(null)
  sessionRef.current = session

  const navigate = useCallback((next: string) => setView(next as View), [])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const data = await getMe(sessionRef.current?.csrf_token || '')
        if (active) {
          const hadSession = sessionRef.current
          setSession(data)
          // Only navigate to Upload on initial session establishment,
          // never on subsequent polls — that would kick the user out of
          // Dashboard / Reconcile / Categories mid-session.
          if (!hadSession && data) setView('upload')
        }
      } catch {
        // Poll failures must not clobber a live session; individual
        // API calls surface their own errors where they occur.
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    const timer = setInterval(load, 30 * 1000)
    return () => {
      active = false
      clearInterval(timer)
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
      const message = error instanceof ApiError ? error.message : 'Could not start a private session. Try again.'
      setApiError(message)
      show({ tone: 'danger', title: 'Session failed', message })
    } finally {
      setLoading(false)
    }
  }, [show])

  const handleUploaded = useCallback((response: UploadResponse) => {
    setDocumentId(response.document.id)
    setDocumentSummary(response.document)
    setRows(response.rows)
    setIssues(response.issues_summary)
    setReceipt(response.privacy_receipt)
    setView('preview')
    show({ tone: 'success', title: 'Statement read', message: 'Your file was processed in memory and never stored.' })
  }, [show])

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
        show({ tone: 'success', title: 'Row saved' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Could not save row.'
        setApiError(message)
        show({ tone: 'danger', title: 'Save failed', message })
      } finally {
        setLoading(false)
      }
    },
    [documentId, session, edits, show]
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
        setConfirmDeleteTarget(null)
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Could not skip row.'
        setApiError(message)
        show({ tone: 'danger', title: 'Skip failed', message })
      } finally {
        setLoading(false)
      }
    },
    [documentId, session, show]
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
      show({ tone: 'success', title: 'Document confirmed' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Could not confirm document.'
      setApiError(message)
      show({ tone: 'danger', title: 'Confirm failed', message })
    } finally {
      setLoading(false)
    }
  }, [documentId, session, issues.errors, show])

  const handleDeleteDocument = useCallback(
    async (targetId?: string) => {
      const id = targetId || documentId
      if (!id || !session) return
      setConfirmDeleteTarget(id)
    },
    [documentId, session]
  )

  const executeDeleteDocument = useCallback(async () => {
    const id = confirmDeleteTarget || documentId
    if (!id || !session) return
    setLoading(true)
    try {
      await deleteDocument(id, session.csrf_token)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      setConfirmDeleteTarget(null)
      setView('upload')
      show({ tone: 'success', title: 'Document deleted' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Could not delete document.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setLoading(false)
    }
  }, [confirmDeleteTarget, documentId, session, show])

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
      const message = error instanceof ApiError ? error.message : 'Could not load privacy summary.'
      setApiError(message)
      show({ tone: 'danger', title: 'Privacy load failed', message })
    } finally {
      setLoading(false)
    }
  }, [session, show])

  const handleDeleteAll = useCallback(async () => {
    if (!session) return
    setLoading(true)
    try {
      await deleteAllData(session.csrf_token)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      await loadPrivacy()
      show({ tone: 'success', title: 'All data deleted' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Could not delete data.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setLoading(false)
    }
  }, [session, loadPrivacy, show])

  const handleRegister = useCallback(
    async (email: string, password: string) => {
      setLoading(true)
      setApiError(null)
      try {
        const data = await registerAccount(email, password, session?.csrf_token || '')
        setSession(data)
        setView('privacy')
        show({ tone: 'success', title: 'Account created' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Could not create account.'
        setApiError(message)
        show({ tone: 'danger', title: 'Register failed', message })
      } finally {
        setLoading(false)
      }
    },
    [session, show]
  )

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      setLoading(true)
      setApiError(null)
      try {
        const data = await loginAccount(email, password, session?.csrf_token || '')
        setSession(data)
        setView('privacy')
        show({ tone: 'success', title: 'Signed in' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Could not sign in.'
        setApiError(message)
        show({ tone: 'danger', title: 'Login failed', message })
      } finally {
        setLoading(false)
      }
    },
    [session, show]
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
      show({ tone: 'success', title: 'Signed out' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Could not sign out.'
      setApiError(message)
      show({ tone: 'danger', title: 'Logout failed', message })
    } finally {
      setLoading(false)
    }
  }, [session, show])

  const handleDeleteAccount = useCallback(() => {
    if (!session) return
    setDeleteAccountPassword('')
    setDeleteAccountDialog(true)
  }, [session])

  const executeDeleteAccount = useCallback(async () => {
    if (!session) return
    setLoading(true)
    try {
      await deleteAccount(deleteAccountPassword, session.csrf_token)
      setSession(null)
      setDocumentId(null)
      setDocumentSummary(null)
      setRows([])
      setIssues({ errors: 0, warnings: 0, flagged_rows: 0, total_rows: 0, balance_chain: 'not_applicable' })
      setReceipt(null)
      setPrivacy(null)
      setDeleteAccountDialog(false)
      setDeleteAccountPassword('')
      setView('landing')
      show({ tone: 'success', title: 'Account deleted' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Could not delete account.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setLoading(false)
    }
  }, [session, deleteAccountPassword, show])

  const trustBack = session ? 'privacy' : 'landing'

  if (loading && !session) {
    return (
      <main id="main-content" className="flex min-h-screen flex-col bg-surface text-ink">
        <Navbar session={null} currentView="landing" onNavigate={navigate} onStartPrivate={startPrivate} onLogout={handleLogout} />
        <div className="flex flex-1 items-center justify-center p-6">
          <Spinner className="text-success" />
          <p className="ml-2 animate-pulse text-sm text-muted">Starting your private session…</p>
        </div>
        <Footer onNavigate={navigate} />
      </main>
    )
  }

  return (
    <main id="main-content" className="flex min-h-screen flex-col bg-surface text-ink">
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
            balanceChainBadge={balanceChainBadge}
            setEditingRowId={setEditingRowId}
            setEdits={setEdits}
            confirmDeleteTarget={confirmDeleteTarget}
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
            session={session}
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

      {/* Delete document confirmation dialog */}
      <Dialog
        open={confirmDeleteTarget !== null}
        onClose={() => setConfirmDeleteTarget(null)}
        title="Delete document"
        description="This deletes the document and its derived rows. Runs referencing it will be removed too."
      >
        <Button variant="danger" onClick={executeDeleteDocument} loading={loading}>
          Delete
        </Button>
        <Button onClick={() => setConfirmDeleteTarget(null)}>Cancel</Button>
      </Dialog>

      {/* Delete account dialog (replaces window.prompt) */}
      <Dialog
        open={deleteAccountDialog}
        onClose={() => setDeleteAccountDialog(false)}
        title="Delete account"
        description="Type your password to delete your account and all data."
      >
        <Input
          label="Password"
          type="password"
          value={deleteAccountPassword}
          onChange={(event) => setDeleteAccountPassword(event.target.value)}
          className="w-full"
          disabled={loading}
        />
        <div className="flex justify-end">
          <Button variant="danger" onClick={executeDeleteAccount} loading={loading} disabled={!deleteAccountPassword}>
            Delete account
          </Button>
          <Button onClick={() => setDeleteAccountDialog(false)}>Cancel</Button>
        </div>
      </Dialog>
    </main>
  )
}

function PreviewContent({
  documentSummary,
  issues,
  rows,
  receipt,
  apiError,
  balanceChainBadge,
  setEditingRowId,
  setEdits,
  confirmDeleteTarget,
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
  balanceChainBadge: (s: string) => JSX.Element
  setEditingRowId: (v: string | null) => void
  setEdits: (v: Record<string, string>) => void
  confirmDeleteTarget: string | null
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
      <Card padded>
        <CardHeader>
          <div>
            <CardTitle>Review &amp; fix rows</CardTitle>
            <p className="mt-1 text-sm text-muted">
              Flagged rows appear first. Fix cells or skip rows, then confirm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-muted">
              {documentSummary.provider}
            </span>
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-muted">
              {documentSummary.period_start} to {documentSummary.period_end}
            </span>
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs text-muted">
              ••••{documentSummary.account_masked || '—'}
            </span>
            {balanceChainBadge(issues.balance_chain)}
          </div>
        </CardHeader>
        <CardBody>
          <div className="mb-4 text-sm">
            <span className="font-medium tabular-nums">{issues.total_rows} rows</span>{' · '}
            <span className={`tabular-nums ${issues.flagged_rows ? 'text-warning' : 'text-muted'}`}>
              {issues.flagged_rows} flagged
            </span>{' · '}
            <span className={`tabular-nums ${issues.errors ? 'text-danger' : 'text-success'}`}>
              {issues.errors} error{issues.errors !== 1 ? 's' : ''} to fix{' · '}
            </span>
            <span className={`tabular-nums ${issues.warnings ? 'text-warning' : 'text-muted'}`}>
              {issues.warnings} warning{issues.warnings !== 1 ? 's' : ''}
            </span>
          </div>
          {apiError && (
            <Alert tone="danger" title="Error">
              {apiError}
            </Alert>
          )}
          <div className="space-y-3">
            {rows.map((row) => (
              <article
                key={row.id}
                className={`rounded-card border p-4 ${row.status === 'flagged' ? 'border-warning/30 bg-warning-tint/40' : 'border-border bg-white'}`}
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.status === 'flagged' ? 'bg-warning-tint text-warning' : 'bg-success-tint text-primary-dark'}`}>
                    Row {row.ordinal} · {row.status}
                  </span>
                  {documentSummary.status === 'confirmed' && (
                    <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-muted">
                      Confirmed
                    </span>
                  )}
                </div>
                {row.checks.length > 0 && (
                  <div className="mb-3 space-y-1">
                    {row.checks.map((check: RowCheck, index) => (
                      <div
                        key={index}
                        className={`rounded-control border px-2.5 py-1.5 text-xs ${check.severity === 'error' ? 'border-danger/20 bg-danger-tint text-danger' : 'border-warning/20 bg-warning-tint text-warning'}`}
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
                      <span className="text-muted">{key}</span>{': '}
                      {editingRowId === row.id ? (
                        <Input
                          value={edits[key] ?? value}
                          onChange={(e) => setEdits({ ...edits, [key]: e.target.value })}
                          className="h-8 px-2 text-sm"
                          disabled={loading}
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
                      <Button onClick={() => handleSaveRow(row.id)} disabled={loading}>
                        Save
                      </Button>
                      <Button variant="outline" onClick={() => {
                        setEditingRowId(null)
                        setEdits({})
                      }}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      {row.status === 'flagged' && (
                        <Button variant="outline" onClick={() => {
                          setEditingRowId(row.id)
                          setEdits(row.cells)
                        }}>
                          Fix row
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        disabled={loading || documentSummary.status === 'confirmed'}
                        onClick={() => handleDeleteDocument(row.id)}
                      >
                        Skip row
                      </Button>
                    </>
                  )}
                </div>
                {confirmDeleteTarget === row.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface p-2.5">
                    <p className="text-xs text-muted">Skip this row? It will be excluded from transactions.</p>
                    <Button variant="danger" onClick={() => handleSkipRow(row.id)}>
                      Yes, skip
                    </Button>
                    <Button variant="outline" onClick={() => handleDeleteDocument(undefined)}>
                      Cancel
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="outline" onClick={() => setView('privacy')}>
              Privacy centre
            </Button>
            <Button
              disabled={loading || issues.errors > 0 || documentSummary.status === 'confirmed'}
              onClick={handleConfirm}
            >
              {loading ? 'Confirming…' : issues.errors > 0 ? `Fix ${issues.errors} error${issues.errors !== 1 ? 's' : ''} first` : 'Confirm document'}
            </Button>
            <Button variant="outline" disabled={loading || !documentSummary.id} onClick={() => handleDeleteDocument()} className="text-danger">
              Delete document
            </Button>
          </div>
        </CardBody>
      </Card>
      {receipt && (
        <section className="mt-8 Card">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success-tint text-success">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
            Privacy Receipt
          </h2>
          <dl className="mt-3 space-y-1.5 text-sm text-muted">
            <div className="flex justify-between gap-3">
              <dt>File</dt>
              <dd className="text-right">{receipt.file.kind} · {receipt.file.provider} · {receipt.file.size_kb} KB</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Read</dt>
              <dd className="text-right tabular-nums">{receipt.read.rows} rows{receipt.read.period_start ? ` (${formatDate(receipt.read.period_start)} to ${formatDate(receipt.read.period_end)})` : ''}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Stored</dt>
              <dd className="text-right tabular-nums">{receipt.stored.documents} document, {receipt.stored.import_rows} rows, {receipt.stored.transactions} transactions</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Not stored</dt>
              <dd className="max-w-xs text-right">{receipt.not_stored.join(', ')}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Expires</dt>
              <dd className="text-right">{formatDate(receipt.expires_at)}</dd>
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
  session,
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
  session: SessionState | null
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
      <Card padded>
        <CardHeader>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Privacy centre</h1>
          <p className="mt-1 text-sm text-muted">
            Everything Hisaab knows about you, and how to erase it.
          </p>
        </CardHeader>
        <CardBody>
          {apiError && (
            <Alert tone="danger" title="Error">
              {apiError}
            </Alert>
          )}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-card border border-border bg-white p-4">
              <p className="text-xs text-muted">Mode</p>
              <p className="mt-1 text-sm font-medium text-ink capitalize">{privacy.mode}</p>
            </div>
            <div className="rounded-card border border-border bg-white p-4">
              <p className="text-xs text-muted">Session expires</p>
              <p className="mt-1 text-sm font-medium text-ink">{formatDate(privacy.session_expires_at)}</p>
            </div>
            <div className="rounded-card border border-border bg-white p-4">
              <p className="text-xs text-muted">Data region</p>
              <p className="mt-1 text-sm font-medium text-ink">{privacy.region}</p>
            </div>
            <div className="rounded-card border border-border bg-white p-4">
              <p className="text-xs text-muted">Private session TTL</p>
              <p className="mt-1 text-sm font-medium tabular-nums text-ink">{privacy.retention.private_session_ttl_hours} hours</p>
            </div>
          </div>

          <div className="mt-4 rounded-card border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">What we store</h2>
            <dl className="mt-3 space-y-2 text-sm text-muted">
              {Object.entries(privacy.counts).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt className="capitalize">{key.replace(/_/g, ' ')}</dt>
                  <dd className="font-mono tabular-nums text-ink">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-4 rounded-card border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">Consent</h2>
            <p className="mt-2 text-sm text-muted">
              Policy version: <span className="font-mono text-ink">{privacy.consent.policy_version}</span> —{' '}
              {privacy.consent.purpose}
            </p>
            <p className="mt-1 text-sm text-muted">
              Active:{' '}
              <span className={privacy.consent.active ? 'font-semibold text-success' : 'font-semibold text-danger'}>
                {privacy.consent.active ? 'Yes' : 'No'}
              </span>{' '}
              {privacy.consent.granted_at && `(granted ${formatDate(privacy.consent.granted_at)})`}
            </p>
          </div>

          <div className="mt-4 rounded-card border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">Documents</h2>
            <div className="mt-3 space-y-2">
              {privacy.documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-2 text-sm last:border-0 last:pb-0">
                  <span className="max-w-xs truncate font-medium text-ink">{doc.id.slice(0, 8)}…</span>
                  <span className="text-muted">{doc.kind} · {doc.provider}</span>
                  <span className="text-muted tabular-nums">{doc.account_masked || '—'}</span>
                  <span className="text-muted">{formatDate(doc.expires_at)}</span>
                  <Button variant="outline" size="sm" onClick={() => { setView('preview'); handleDeleteDocument(doc.id) }}>
                    Open
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleDeleteDocument(doc.id)} className="text-danger">
                    Delete
                  </Button>
                </div>
              ))}
              {privacy.documents.length === 0 && <p className="text-sm text-muted">No documents.</p>}
            </div>
          </div>

          <div className="mt-4 rounded-card border border-danger/20 bg-danger-tint/50 p-5">
            <h2 className="text-sm font-semibold text-danger">Delete everything</h2>
            <p className="mt-1.5 text-sm text-danger/90">
              This deletes all documents, rows, and transactions for this session. Account credentials (if you created one) and consent records are kept.
            </p>
            <Button variant="danger" onClick={handleDeleteAll} disabled={loading} className="mt-3">
              {loading ? 'Deleting…' : 'Delete all my data'}
            </Button>
          </div>

          <div className="mt-4 rounded-card border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">Account</h2>
            {session && session.user ? (
              <>
                <p className="mt-2 text-sm text-muted">
                  Signed in as <span className="font-mono text-ink">{session.user.email}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" onClick={handleLogout} className="text-danger">
                    Sign out
                  </Button>
                  <Button variant="outline" onClick={handleDeleteAccount} className="text-danger">
                    Delete account
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted">
                  Keep your analysis beyond the session by creating an account.
                </p>
                <div className="mt-3 space-y-3">
                  <RegisterLoginForm
                    handleRegister={handleRegister}
                    handleLogin={handleLogin}
                    loading={loading}
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-4 rounded-card border border-border bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">Recent audit events</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm text-muted">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium">
                    <th className="pb-2">Time</th>
                    <th className="pb-2">Action</th>
                    <th className="pb-2">Entity</th>
                    <th className="pb-2">ID</th>
                  </tr>
                </thead>
                <tbody>
                  {auditEvents.length > 0 ? (
                    auditEvents.map((event) => (
                      <tr key={event.id} className="border-b border-border/60">
                        <td className="p-2">{formatDate(event.created_at)}</td>
                        <td className="p-2 font-mono text-xs">{event.action}</td>
                        <td className="p-2">{event.entity_type}</td>
                        <td className="p-2">{event.entity_id ?? '—'}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="p-2 text-sm text-muted">No audit events yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function RegisterLoginForm({
  handleRegister,
  handleLogin,
  loading,
}: {
  handleRegister: (email: string, password: string) => void
  handleLogin: (email: string, password: string) => void
  loading: boolean
}) {
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  return (
    <>
      <p className="mt-2 text-sm text-muted">Already have an account? Signing in attaches a new session to your existing account.</p>
      <div className="mt-3 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Email</label>
          <Input id="reg-email" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className="h-10 w-full px-3 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Password (at least 10 characters)</label>
          <Input id="reg-password" type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} className="h-10 w-full px-3 text-sm" />
        </div>
        <Button disabled={loading} onClick={() => handleRegister(regEmail, regPassword)}>
          {loading ? 'Creating…' : 'Create account'}
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted">Already have an account? Signing in attaches a new session to your existing account.</p>
      <div className="mt-3 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Email</label>
          <Input id="login-email" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="h-10 w-full px-3 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Password</label>
          <Input id="login-password" type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} className="h-10 w-full px-3 text-sm" />
        </div>
        <Button disabled={loading} onClick={() => handleLogin(loginEmail, loginPassword)}>
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </div>
    </>
  )
}
