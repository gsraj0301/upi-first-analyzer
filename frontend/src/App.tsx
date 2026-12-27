import { useCallback, useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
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

  useEffect(() => {
    let active = true
    const loadDocument = async () => {
      if (view !== 'preview' || !documentId || documentSummary || !session) return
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
        <Navbar session={null} onStartPrivate={startPrivate} onLogout={handleLogout} onView={(view: string) => setView(view as View)} currentView="landing" />
        <p className="text-sm text-hisaab-muted mt-12">Starting your private session…</p>
        <Footer />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-hisaab-paper text-hisaab-ink flex flex-col">
      <Navbar
        session={session}
        onStartPrivate={startPrivate}
        onLogout={handleLogout}
        onView={(view: string) => setView(view as View)}
        currentView={view}
      />

      <div className="flex-1">
        {view === 'landing' && !session && (
          <LandingPage onStartPrivate={startPrivate} apiError={apiError} loading={loading} />
        )}

        {session && (
          <>
            {view === 'upload' && (
              <UploadContent
                apiError={apiError}
                consentAccepted={consentAccepted}
                consentVersion={consentVersion}
                setConsentAccepted={setConsentAccepted}
                uploadFile={uploadFile}
                setUploadFile={setUploadFile}
                uploadKind={uploadKind}
                setUploadKind={setUploadKind}
                uploadProvider={uploadProvider}
                setUploadProvider={setUploadProvider}
                pdfPassword={pdfPassword}
                setPdfPassword={setPdfPassword}
                isPdfFile={isPdfFile}
                loading={loading}
                handleUpload={handleUpload}
              />
            )}

            {view === 'preview' && documentSummary && (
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
                setView={(view: string) => setView(view as View)}
              />
            )}

            {view === 'reconcile' && <ReconcileView csrf={csrf} />}

            {view === 'dashboard' && <DashboardView csrf={csrf} />}

            {view === 'categories' && <CategoriesView csrf={csrf} />}

              {view === 'privacy' && (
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
                setView={(view: string) => setView(view as View)}
              />
            )}

            {view === 'privacy-notice' && <PrivacyView csrf={csrf} />}

            {view === 'security' && <SecurityView />}
          </>
        )}
      </div>

      <Footer />
    </main>
  )
}

function LandingPage({
  onStartPrivate,
  apiError,
  loading,
}: {
  onStartPrivate: () => void
  apiError: string | null
  loading: boolean
}) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-16">
      {/* Hero */}
      <header className="flex flex-col gap-6 text-center sm:text-left">
        <span className="w-fit rounded-full bg-hisaab-teal-tint px-3 py-1 text-xs font-semibold text-hisaab-teal self-start sm:self-start">
          Hisaab · Bank vs UPI reconciliation
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-hisaab-ink sm:text-5xl">
          Your bank and UPI statements, matched.
        </h1>
        <p className="max-w-xl text-base text-hisaab-muted sm:text-lg">
          No bank login. No OTP. Your file is read in memory and never stored.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-start sm:justify-start">
          <button
            type="button"
            disabled={loading}
            onClick={onStartPrivate}
            className={`rounded-lg px-6 py-3 text-sm font-semibold transition ${
              loading
                ? 'bg-slate-400 text-white cursor-not-allowed'
                : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
            }`}
          >
            {loading ? 'Starting…' : 'Analyze privately'}
          </button>
        </div>
        {apiError && (
          <div className="rounded-lg bg-hisaab-problem-bg p-4 text-sm text-hisaab-problem self-start sm:self-start">
            {apiError}
          </div>
        )}
      </header>

      {/* Trust strip */}
      <section className="flex flex-wrap justify-center gap-4 sm:justify-start border-b border-hisaab-border pb-8">
        {[
          'No bank login',
          'File never stored',
          'Evidence on every match',
        ].map((label, i) => (
          <span key={i} className="flex items-center gap-2 rounded-lg border border-hisaab-border bg-white px-4 py-2 text-sm text-hisaab-ink">
            <span className="w-2 h-2 rounded-full bg-hisaab-teal"></span>
            {label}
          </span>
        ))}
      </section>

      {/* What we offer */}
      <section className="space-y-8">
        <h2 className="text-xl font-bold text-hisaab-ink">What we offer</h2>
        <div className="grid gap-6 sm:grid-cols-3">
          {[
            {
              title: 'Upload',
              description:
                'Drop your HDFC bank statement and Google Pay UPI statement. Excel, CSV, or PDF.',
            },
            {
              title: 'Match',
              description:
                'We reconcile every payment and flag anything that needs your check.',
            },
            {
              title: 'Review',
              description:
                'See matched items, open items, fees, and spending categories with evidence.',
            },
          ].map((step, i) => (
            <div
              key={i}
              className="rounded-xl border border-hisaab-border bg-white p-6 flex flex-col gap-3"
            >
              <span className="w-8 h-8 rounded-lg bg-hisaab-teal-tint flex items-center justify-center text-hisaab-teal font-bold">
                {i + 1}
              </span>
              <h3 className="text-sm font-bold text-hisaab-ink">{step.title}</h3>
              <p className="text-sm text-hisaab-muted leading-relaxed">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Contact - only on landing */}
      <section className="mt-12 rounded-xl border border-hisaab-border bg-white p-8 text-center sm:text-left">
        <h2 className="text-lg font-bold text-hisaab-ink mb-4">Get in touch</h2>
        <p className="text-sm text-hisaab-muted mb-4 max-w-md mx-auto sm:mx-0">
          Have questions or need help? Reach out to us directly.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center sm:justify-start items-center">
          <a
            href="mailto:support@hisaab.example"
            className="rounded-lg bg-hisaab-teal px-4 py-2 text-sm font-semibold text-white hover:bg-hisaab-teal-dark"
          >
            Email us
          </a>
          <p className="text-xs text-hisaab-muted mx-auto sm:mx-0">
            Made by Raj Gv
          </p>
        </div>
      </section>
    </div>
  )
}

function UploadContent({
  apiError,
  consentAccepted,
  consentVersion,
  setConsentAccepted,
  uploadFile,
  setUploadFile,
  uploadKind,
  setUploadKind,
  uploadProvider,
  setUploadProvider,
  pdfPassword,
  setPdfPassword,
  isPdfFile,
  loading,
  handleUpload,
}: {
  apiError: string | null
  consentAccepted: boolean
  consentVersion: string
  setConsentAccepted: (v: boolean) => void
  uploadFile: File | null
  setUploadFile: (v: File | null) => void
  uploadKind: 'bank_statement' | 'upi_report'
  setUploadKind: (v: 'bank_statement' | 'upi_report') => void
  uploadProvider: string
  setUploadProvider: (v: string) => void
  pdfPassword: string
  setPdfPassword: (v: string) => void
  isPdfFile: boolean
  loading: boolean
  handleUpload: () => void
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h2 className="text-xl font-bold mb-2">Upload a statement</h2>
      <p className="text-sm text-hisaab-muted mb-6">
        Upload an HDFC bank statement (Excel/CSV/PDF) or a Google Pay report (CSV/JSON/PDF).
        Raw files are processed in memory and never stored.
      </p>
      {apiError && (
        <div className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">{apiError}</div>
      )}
      <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-hisaab-ink mb-1">Statement type</label>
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
          <label className="block text-sm font-medium text-hisaab-ink mb-1">Provider</label>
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
        </div>
        <div>
          <label className="block text-sm font-medium text-hisaab-ink mb-1">File</label>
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
            className={`block text-sm font-medium mb-1 ${isPdfFile ? 'text-hisaab-ink' : 'text-hisaab-muted'}`}
          >
            PDF password
          </label>
          <input
            id="pdf-password"
            type="password"
            disabled={!isPdfFile}
            value={pdfPassword}
            onChange={(e) => setPdfPassword(e.target.value)}
            placeholder={isPdfFile ? 'Leave blank unless the PDF is locked' : 'Not needed for Excel/CSV/JSON files'}
            autoComplete="off"
            className={`block w-full rounded-lg border px-3 py-2 text-sm ${isPdfFile ? 'border-hisaab-border bg-white text-hisaab-ink' : 'border-hisaab-border bg-hisaab-paper text-hisaab-muted cursor-not-allowed'}`}
          />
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
            I accept the privacy notice (version {consentVersion}). This consent is required before the first upload.
          </label>
        </div>
        <button
          type="button"
          disabled={loading || !uploadFile || !consentAccepted}
          onClick={handleUpload}
          className={`w-full rounded-lg px-4 py-2 text-sm font-semibold transition ${
            loading || !uploadFile || !consentAccepted
              ? 'bg-slate-400 text-white cursor-not-allowed'
              : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
          }`}
        >
          {loading ? 'Uploading…' : 'Upload and preview'}
        </button>
      </form>
    </div>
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
          onClick={() => {
            setView('privacy')
          }}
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
          disabled={loading || !documentSummary.id}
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
                {receipt.file.kind} · {receipt.file.provider} · {receipt.file.size_kb} KB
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
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h2 className="text-xl font-bold mb-2">Privacy centre</h2>
      {apiError && (
        <div className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">{apiError}</div>
      )}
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
          <p className="text-sm font-medium">{privacy.retention.private_session_ttl_hours} hours</p>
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
          This deletes all documents, rows, and transactions for this session. Account credentials
          (if you created one) and consent records are kept.
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={handleDeleteAll}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
            loading ? 'bg-slate-400 text-white cursor-not-allowed' : 'bg-hisaab-problem text-white'
          }`}
        >
          {loading ? 'Deleting…' : 'Delete all my data'}
        </button>
      </div>
      <div className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <h3 className="text-sm font-semibold mb-2">Account</h3>
        {session && session.user ? (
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
                <label className="block text-xs font-medium text-hisaab-muted mb-1">Email</label>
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
                  loading ? 'bg-slate-400 text-white cursor-not-allowed' : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
                }`}
              >
                {loading ? 'Creating…' : 'Create account'}
              </button>
            </div>
            <p className="text-xs text-hisaab-muted mt-2">
              Already have an account? Signing in attaches a new session to your existing account.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-hisaab-muted mb-1">Email</label>
                <input
                  id="login-email"
                  type="email"
                  className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-hisaab-muted mb-1">Password</label>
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
                  loading ? 'bg-slate-400 text-white cursor-not-allowed' : 'bg-hisaab-teal text-white hover:bg-hisaab-teal-dark'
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
    </div>
  )
}
