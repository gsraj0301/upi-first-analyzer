import { useCallback, useEffect, useState } from 'react'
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
  uploadDocument,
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
} from './lib/api'

type View = 'landing' | 'upload' | 'preview' | 'reconcile' | 'dashboard' | 'categories' | 'privacy' | 'privacy-notice' | 'security'

const ALLOWED_UPLOAD_EXT: Record<string, string> = {
  bank_statement: '.xls .xlsx .csv .pdf',
  upi_report: '.json .csv .pdf',
}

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
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadKind, setUploadKind] = useState<'bank_statement' | 'upi_report'>('bank_statement')
  const [uploadProvider, setUploadProvider] = useState('auto')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [consentVersion, setConsentVersion] = useState('2026-12-27')
  const [pdfPassword, setPdfPassword] = useState('')
  const [editingRowId, setEditingRowId] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [confirmDeleteRowId, setConfirmDeleteRowId] = useState<string | null>(null)

  const csrf = session?.csrf_token || ''
  const isPdfFile = !!uploadFile && uploadFile.name.toLowerCase().endsWith('.pdf')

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

  const handleUpload = useCallback(async () => {
    if (!uploadFile) return
    setLoading(true)
    setApiError(null)
    try {
      const response = await uploadDocument(
        uploadFile,
        uploadKind,
        uploadProvider,
        consentVersion,
        csrf,
        pdfPassword || undefined
      )
      setDocumentId(response.document.id)
      setDocumentSummary(response.document)
      setRows(response.rows)
      setIssues(response.issues_summary)
      setReceipt(response.privacy_receipt)
      setPdfPassword('')
      setView('preview')
    } catch (error) {
      setApiError(error instanceof ApiError ? error.message : 'Upload failed. Try again.')
      if (error instanceof ApiError && error.code.startsWith('pdf_password')) {
        requestAnimationFrame(() => document.getElementById('pdf-password')?.focus())
      }
    } finally {
      setLoading(false)
    }
  }, [uploadFile, uploadKind, uploadProvider, consentVersion, csrf, pdfPassword])

  const refreshDocument = useCallback(
    async (targetId?: string) => {
      const id = targetId || documentId
      if (!id || !session) return
      try {
        const document = await getDocument(id, session.csrf_token)
        const rowList = await listRows(id, null, session.csrf_token)
        setDocumentSummary(document.document)
        setRows(rowList.rows)
        setIssues(document.issues_summary)
      } catch (error) {
        setApiError(error instanceof ApiError ? error.message : 'Could not reload document.')
      }
    },
    [documentId, session]
  )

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

  if (loading && !session) {
    return (
      <main className="min-h-screen bg-hisaab-paper text-hisaab-ink p-6">
        <p className="text-sm text-hisaab-muted">Starting your private session…</p>
      </main>
    )
  }

  const sessionExpiry = session ? expiresLabel(session.expires_at) : '—'

  return (
    <main className="min-h-screen bg-hisaab-paper text-hisaab-ink">
      {view === 'landing' && !session && (
        <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-16">
          <header className="flex flex-col gap-4">
            <span className="w-fit rounded-full bg-hisaab-teal-tint px-3 py-1 text-xs font-semibold text-hisaab-teal">
              UPI-First Finance Analyzer · Phase 3a
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
              Reconcile your bank statement with your UPI app.
            </h1>
            <p className="max-w-xl text-base text-hisaab-muted sm:text-lg">
              Start a Private Session, upload an HDFC statement, review flagged rows, confirm, and see
              your Privacy Receipt. No bank login, PIN, or OTP.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={startPrivate}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  loading
                    ? 'bg-slate-400 text-white cursor-not-allowed'
                    : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                }`}
              >
                {loading ? 'Starting…' : 'Start Private Session'}
              </button>
            </div>
          </header>
          {apiError && (
            <div className="rounded-lg bg-hisaab-problem-bg p-4 text-sm text-hisaab-problem">{apiError}</div>
          )}
        </div>
      )}

      {session && (
        <>
          <header className="sticky top-0 z-10 bg-white border-b border-hisaab-border px-4 py-3">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold">UPI-First Analyzer</span>
                <span className="text-xs text-hisaab-muted">· Private Session</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md bg-hisaab-paper px-2 py-1 text-hisaab-ink">
                  Session expires {sessionExpiry}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setView('upload')}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Upload statement
                </button>
                <button
                  type="button"
                  onClick={() => setView('dashboard')}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => setView('reconcile')}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Reconcile
                </button>
                <button
                  type="button"
                  onClick={() => setView('categories')}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Categories
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('privacy')
                    loadPrivacy()
                  }}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Privacy centre
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                >
                  End session
                </button>
              </div>
            </div>
          </header>

          {view === 'upload' && (
            <div className="mx-auto max-w-3xl px-4 py-8">
              <h2 className="text-xl font-bold mb-2">Upload a statement</h2>
              <p className="text-sm text-hisaab-muted mb-6">
                Upload an HDFC bank statement (Excel/CSV/PDF) or a Google Pay report
                (CSV/JSON/PDF). Raw files are processed in memory and never stored.
              </p>
              {apiError && (
                <div className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">{apiError}</div>
              )}
              <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-hisaab-ink mb-1">
                    Statement type
                  </label>
                  <select
                    value={uploadKind}
                    onChange={(e) => setUploadKind(e.target.value as 'bank_statement' | 'upi_report')}
                    className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
                  >
                    <option value="bank_statement">HDFC bank statement</option>
                    <option value="upi_report">Google Pay UPI report</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-hisaab-ink mb-1">
                    Provider
                  </label>
                  <select
                    value={uploadProvider}
                    onChange={(e) => setUploadProvider(e.target.value)}
                    className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
                  >
                    <option value="auto">Auto-detect</option>
                    {uploadKind === 'bank_statement' ? (
                      <option value="hdfc">HDFC</option>
                    ) : (
                      <option value="gpay">Google Pay</option>
                    )}
                  </select>
                  <p className="mt-1 text-xs text-hisaab-muted">
                    Auto-detect works for every supported format.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-hisaab-ink mb-1">
                    File
                  </label>
                  <input
                    type="file"
                    accept={ALLOWED_UPLOAD_EXT[uploadKind]}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null
                      setUploadFile(file)
                      setPdfPassword('')
                    }}
                    className="block w-full text-sm text-hisaab-muted file:mr-4 file:rounded-lg file:border-0 file:bg-hisaab-paper file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-hisaab-ink"
                  />
                  <p className="mt-1 text-xs text-hisaab-muted">
                    Up to 10 MB and 5,000 rows. The file is not stored after processing.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="pdf-password"
                    className={`block text-sm font-medium mb-1 ${
                      isPdfFile ? 'text-hisaab-ink' : 'text-hisaab-muted'
                    }`}
                  >
                    PDF password
                  </label>
                  <input
                    id="pdf-password"
                    type="password"
                    disabled={!isPdfFile}
                    value={pdfPassword}
                    onChange={(e) => setPdfPassword(e.target.value)}
                    placeholder={
                      isPdfFile
                        ? 'Leave blank unless the PDF is locked'
                        : 'Not needed for Excel/CSV/JSON files'
                    }
                    autoComplete="off"
                    className={`block w-full rounded-lg border px-3 py-2 text-sm ${
                      isPdfFile
                        ? 'border-hisaab-border bg-white text-hisaab-ink'
                        : 'border-hisaab-border bg-hisaab-paper text-hisaab-muted cursor-not-allowed'
                    }`}
                  />
                  <p className="mt-1 text-hisaab-muted text-xs">
                    {isPdfFile
                      ? 'Used only to unlock password-protected PDFs in memory; never stored. Two wrong tries trigger a short wait.'
                      : 'Choose a PDF file to enable this field.'}
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <input
                    id="consent"
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={() => setConsentAccepted(!consentAccepted)}
                    className="mt-1 rounded border-hisaab-border bg-hisaab-paper text-hisaab-ink focus:ring-hisaab-teal"
                  />
                  <label htmlFor="consent" className="text-sm text-hisaab-ink leading-snug">
                    I have read and accept the privacy notice (version{' '}
                    {privacy?.consent.policy_version || consentVersion}). This consent is required before
                    the first upload.
                  </label>
                </div>
                <button
                  type="button"
                  disabled={loading || !uploadFile || !consentAccepted}
                  onClick={handleUpload}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    loading || !uploadFile || !consentAccepted
                      ? 'bg-slate-400 text-white cursor-not-allowed'
                      : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                  }`}
                >
                  {loading ? 'Uploading…' : 'Upload and preview'}
                </button>
              </form>
            </div>
          )}

          {view === 'preview' && documentSummary && (
            <div className="mx-auto max-w-3xl px-4 py-8">
              <div className="flex flex-col sm:flex-row sm:items-between sm:justify-between gap-4 mb-6">
                <div>
                  <h2 className="text-xl font-bold">Review &amp; fix rows</h2>
                  <p className="text-sm text-hisaab-muted">
                    Flagged rows appear first. Fix cells or skip rows, then confirm.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="text-xs font-mono text-hisaab-muted">{documentSummary.provider}</span>
                  <span className="text-xs font-mono text-hisaab-muted">
                    {documentSummary.period_start} to {documentSummary.period_end}
                  </span>
                  <span className="text-xs font-mono text-hisaab-muted">
                    ••••{documentSummary.account_masked || '—'}
                  </span>
                  {balanceChainBadge(issues.balance_chain)}
                </div>
              </div>
              <div className="mb-4 text-sm">
                <span className="font-medium">{issues.total_rows} rows</span>{' · '}
                <span className={issues.flagged_rows ? 'text-hisaab-problem' : 'text-hisaab-muted'}>
                  {issues.flagged_rows} flagged
                </span>{' · '}
                <span className={issues.errors ? 'text-hisaab-problem' : 'text-hisaab-teal'}>
                  {issues.errors} error{issues.errors !== 1 ? 's' : ''} to fix{' · '}
                </span>
                <span className={issues.warnings ? 'text-hisaab-amber' : 'text-hisaab-muted'}>
                  {issues.warnings} warning{issues.warnings !== 1 ? 's' : ''}
                </span>
              </div>
              {apiError && (
                <div className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">{apiError}</div>
              )}
              <div className="space-y-3">
                {rows.map((row) => (
                  <article
                    key={row.id}
                    className={`rounded-xl border p-3 ${
                      row.status === 'flagged' ? 'bg-hisaab-problem-bg border-hisaab-border' : 'bg-white border-hisaab-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-start gap-4 mb-2">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                        row.status === 'flagged'
                          ? 'text-hisaab-problem bg-hisaab-problem-bg'
                          : 'text-hisaab-teal bg-hisaab-teal-tint'
                      }`}>
                        Row {row.ordinal} · {row.status}
                      </span>
                      {documentSummary.status === 'confirmed' && (
                        <span className="rounded-md px-2 py-0.5 text-xs text-hisaab-muted bg-hisaab-paper">
                          Confirmed
                        </span>
                      )}
                    </div>
                    {row.checks.length > 0 && (
                      <div className="mb-2 space-y-1">
                        {row.checks.map((check: RowCheck, index) => (
                          <div
                            key={index}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                              check.severity === 'error'
                                ? 'border-hisaab-border bg-hisaab-problem-bg text-hisaab-problem'
                                : 'border-hisaab-border bg-hisaab-amber-bg text-hisaab-amber'
                            }`}
                          >
                            <span className="font-bold">{check.rule_id}/{check.code}:</span>{' '}
                            {check.message}
                            {check.fields.length && (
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
                              className="rounded border border-hisaab-border bg-white px-1.5 py-0.5 text-sm"
                            />
                          ) : (
                            <span className="truncate max-w-xs">{value}</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {editingRowId === row.id ? (
                        <>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => handleSaveRow(row.id)}
                            className="rounded-lg bg-hisaab-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-hisaab-teal-dark"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRowId(null)
                              setEdits({})
                            }}
                            className="rounded-lg border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink hover:bg-hisaab-paper"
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
                              className="rounded-lg bg-hisaab-amber-bg px-3 py-1.5 text-xs font-semibold text-hisaab-amber border border-hisaab-border hover:bg-hisaab-amber-bg"
                            >
                              Fix row
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={loading || documentSummary.status === 'confirmed'}
                            onClick={() => setConfirmDeleteRowId(row.id)}
                            className="rounded-lg border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                          >
                            Skip row
                          </button>
                        </>
                      )}
                    </div>
                    {confirmDeleteRowId === row.id && (
                      <div className="mt-2 flex gap-2">
                        <p className="text-xs text-hisaab-muted">
                          Skip this row? It will be excluded from transactions.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSkipRow(row.id)}
                          className="rounded-lg bg-hisaab-problem-bg px-3 py-1.5 text-xs font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                        >
                          Yes, skip
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRowId(null)}
                          className="rounded-lg border border-hisaab-border px-3 py-1.5 text-xs font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
              <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setView('privacy')}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-ink hover:bg-hisaab-paper"
                >
                  Privacy centre
                </button>
                <button
                  type="button"
                  disabled={loading || issues.errors > 0 || documentSummary.status === 'confirmed'}
                  onClick={handleConfirm}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                    loading || issues.errors > 0 || documentSummary.status === 'confirmed'
                      ? 'bg-slate-400 text-white cursor-not-allowed'
                      : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                  }`}
                >
                  {loading ? 'Confirming…' : issues.errors > 0 ? 'Fix errors first' : 'Confirm document'}
                </button>
                <button
                  type="button"
                  disabled={loading || !documentId}
                  onClick={() => handleDeleteDocument()}
                  className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                >
                  Delete document
                </button>
              </div>
              {receipt && (
                <section className="mt-8 rounded-xl border border-hisaab-border bg-white p-4">
                  <h3 className="text-sm font-semibold mb-2">Privacy Receipt</h3>
                  <dl className="text-sm space-y-1 text-hisaab-muted">
                    <div className="flex justify-between">
                      <dt>File</dt>
                      <dd>
                        {receipt.file.kind} · {receipt.file.provider} ·
                        {receipt.file.size_kb} KB
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Read</dt>
                      <dd>
                        {receipt.read.rows} rows{receipt.read.period_start ? ` (${receipt.read.period_start} to ${receipt.read.period_end})` : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Stored</dt>
                      <dd>
                        {receipt.stored.documents} document, {receipt.stored.import_rows} rows, {receipt.stored.transactions} transactions
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Not stored</dt>
                      <dd className="max-w-xs truncate">{receipt.not_stored.join(', ')}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Expires</dt>
                      <dd>{expiresLabel(receipt.expires_at)}</dd>
                    </div>
                  </dl>
                </section>
              )}
            </div>
          )}

          {view === 'reconcile' && <ReconcileView csrf={csrf} />}

          {view === 'dashboard' && <DashboardView csrf={csrf} />}

          {view === 'categories' && <CategoriesView csrf={csrf} />}

          {view === 'privacy' && (
            <div className="mx-auto max-w-3xl px-4 py-8">
              <h2 className="text-xl font-bold mb-2">Privacy centre</h2>
              {apiError && (
                <div className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">{apiError}</div>
              )}
              {privacy && (
                <>
                  <div className="mb-6 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-hisaab-border bg-white p-4">
                      <p className="text-xs text-hisaab-muted mb-1">Mode</p>
                      <p className="text-sm font-medium">{privacy.mode}</p>
                    </div>
                    <div className="rounded-xl border border-hisaab-border bg-white p-4">
                      <p className="text-xs text-hisaab-muted mb-1">Session expires</p>
                      <p className="text-sm font-medium">{expiresLabel(privacy.session_expires_at)}</p>
                    </div>
                    <div className="rounded-xl border border-hisaab-border bg-white p-4">
                      <p className="text-xs text-hisaab-muted mb-1">Data region</p>
                      <p className="text-sm font-medium">{privacy.region}</p>
                    </div>
                    <div className="rounded-xl border border-hisaab-border bg-white p-4">
                      <p className="text-xs text-hisaab-muted mb-1">Private session TTL</p>
                      <p className="text-sm font-medium">
                        {privacy.retention.private_session_ttl_hours} hours
                      </p>
                    </div>
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                    <h3 className="text-sm font-semibold mb-2">What we store</h3>
                    <dl className="text-sm text-hisaab-muted space-y-2">
                      {Object.entries(privacy.counts).map(([key, value]) => (
                        <div key={key} className="flex justify-between">
                          <dt>{key.replace(/_/g, ' ')}</dt>
                          <dd className="font-mono">{String(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                    <h3 className="text-sm font-semibold mb-2">Consent</h3>
                    <p className="text-sm text-hisaab-muted mb-2">
                      Policy version:{' '}
                      <span className="font-mono">{privacy.consent.policy_version}</span>{' — '}
                      {privacy.consent.purpose}
                    </p>
                    <p className="text-sm text-hisaab-muted">
                      Active:{' '}
                      <span className={privacy.consent.active ? 'text-hisaab-teal' : 'text-hisaab-problem'}>
                        {privacy.consent.active ? 'Yes' : 'No'}
                      </span>{' '}
                      {privacy.consent.granted_at && `(granted ${expiresLabel(privacy.consent.granted_at)})`}
                    </p>
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                    <h3 className="text-sm font-semibold mb-2">Documents</h3>
                    <div className="space-y-2">
                      {privacy.documents.map((doc) => (
                        <div key={doc.id} className="flex flex-wrap items-center gap-2 text-sm border-b pb-2 last:border-0">
                          <span className="font-medium truncate max-w-xs">{doc.id.slice(0, 8)}…</span>
                          <span className="text-hisaab-muted">{doc.kind} · {doc.provider}</span>
                          <span className="text-hisaab-muted">{doc.account_masked || '—'}</span>
                          <span className="text-hisaab-muted">{expiresLabel(doc.expires_at)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setDocumentId(doc.id)
                              setView('preview')
                              refreshDocument(doc.id)
                            }}
                            className="text-xs text-hisaab-teal hover:underline"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDocumentId(doc.id)
                              handleDeleteDocument(doc.id)
                            }}
                            className="text-xs text-hisaab-problem hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                      {privacy.documents.length === 0 && (
                        <p className="text-sm text-hisaab-muted">No documents.</p>
                      )}
                    </div>
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-hisaab-problem-bg p-4">
                    <h3 className="text-sm font-semibold text-hisaab-problem mb-2">Delete everything</h3>
                    <p className="text-sm text-hisaab-problem mb-3">
                      This deletes all documents, rows, and transactions for this session. Account
                      credentials (if you created one) and consent records are kept.
                    </p>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleDeleteAll}
                      className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                        loading
                          ? 'bg-slate-400 text-white cursor-not-allowed'
                          : 'bg-hisaab-problem text-white'
                      }`}
                    >
                      {loading ? 'Deleting…' : 'Delete all my data'}
                    </button>
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                    <h3 className="text-sm font-semibold mb-2">Account</h3>
                    {session.user ? (
                      <>
                        <p className="text-sm text-hisaab-muted mb-3">
                          Signed in as <span className="font-mono">{session.user.email}</span>
                        </p>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                        >
                          Sign out
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteAccount}
                          className="ml-2 rounded-lg border border-hisaab-border px-3 py-1.5 text-sm font-semibold text-hisaab-problem hover:bg-hisaab-problem-bg"
                        >
                          Delete account
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-hisaab-muted mb-3">
                          Keep your analysis beyond the session by creating an account.
                        </p>
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-hisaab-muted mb-1">
                              Email
                            </label>
                            <input
                              id="reg-email"
                              type="email"
                              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-hisaab-muted mb-1">
                              Password (at least 10 characters)
                            </label>
                            <input
                              id="reg-password"
                              type="password"
                              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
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
                            className={`w-full rounded-lg px-3 py-2 text-sm font-semibold transition ${
                              loading
                                ? 'bg-slate-400 text-white cursor-not-allowed'
                                : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                            }`}
                          >
                            {loading ? 'Creating…' : 'Create account'}
                          </button>
                        </div>
                        <p className="text-xs text-hisaab-muted mt-2">
                          Already have an account? Signing in attaches a new session to your existing
                          account.
                        </p>
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-hisaab-muted mb-1">
                              Email
                            </label>
                            <input
                              id="login-email"
                              type="email"
                              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-hisaab-muted mb-1">
                              Password
                            </label>
                            <input
                              id="login-password"
                              type="password"
                              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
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
                            className={`w-full rounded-lg px-3 py-2 text-sm font-semibold transition ${
                              loading
                                ? 'bg-slate-400 text-white cursor-not-allowed'
                                : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                            }`}
                          >
                            {loading ? 'Signing in…' : 'Sign in'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                    <h3 className="text-sm font-semibold mb-2">Recent audit events</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-hisaab-muted">
                        <thead>
                          <tr className="border-b">
                            <th className="pb-2 text-left font-medium">Time</th>
                            <th className="pb-2 text-left font-medium">Action</th>
                            <th className="pb-2 text-left font-medium">Entity</th>
                            <th className="pb-2 text-left font-medium">ID</th>
                          </tr>
                        </thead>
                        <tbody>
                          {auditEvents.length > 0 ? (
                            auditEvents.map((event) => (
                              <tr key={event.id} className="border-b">
                                <td className="p-3 text-hisaab-muted">{event.created_at}</td>
                                <td className="p-3 font-mono text-xs">{event.action}</td>
                                <td className="p-3 text-hisaab-muted">{event.entity_type}</td>
                                <td className="p-3 text-hisaab-muted">{event.entity_id ?? '—'}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={4} className="p-3 text-sm text-hisaab-muted">
                                No audit events yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
              <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
                <h3 className="text-sm font-semibold mb-2">Trust &amp; legal</h3>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setView('privacy-notice')}
                    className="text-sm text-hisaab-teal hover:underline flex items-center gap-1"
                  >
                    Privacy notice <span className="text-xs">→</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('security')}
                    className="text-sm text-hisaab-teal hover:underline flex items-center gap-1"
                  >
                    Security <span className="text-xs">→</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {view === 'privacy-notice' && <PrivacyView csrf={csrf} />}

          {view === 'security' && <SecurityView />}
        </>
      )}
    </main>
  )
}
