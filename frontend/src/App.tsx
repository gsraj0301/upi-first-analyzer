import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import LandingPage from './components/LandingPage'
import UploadView from './components/UploadView'
import PreviewView from './components/PreviewView'
import ReconcileView from './components/ReconcileView'
import CategoriesView from './components/CategoriesView'
import PrivacyCentre from './components/PrivacyCentre'
import PrivacyView from './components/PrivacyView'
import SecurityView from './components/SecurityView'
import TermsView from './components/TermsView'
import {
  ApiError,
  confirmDocument,
  createReconciliation,
  deleteAccount,
  deleteAllData,
  deleteDocument,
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
  type AuditEvent,
  type DocumentRow,
  type DocumentSummary,
  type IssuesSummary,
  type PrivacyReceipt,
  type PrivacySummary,
  type SessionState,
  type UploadResponse,
} from './lib/api'
import { Alert, Button, Dialog, Input, Skeleton, Spinner, useToast } from './components/ui'
import { clearDemoLoaded, markDemoLoaded } from './lib/demo'

const DashboardView = lazy(() => import('./components/DashboardView'))

const EMPTY_ISSUES: IssuesSummary = {
  errors: 0,
  warnings: 0,
  flagged_rows: 0,
  total_rows: 0,
  balance_chain: 'not_applicable',
}

const PREVIEW_STORAGE_KEY = 'hisaab_preview_document'

function readStoredPreviewId(): string | null {
  try {
    return sessionStorage.getItem(PREVIEW_STORAGE_KEY)
  } catch {
    return null
  }
}

function storePreviewId(id: string | null) {
  try {
    if (id) sessionStorage.setItem(PREVIEW_STORAGE_KEY, id)
    else sessionStorage.removeItem(PREVIEW_STORAGE_KEY)
  } catch {
    // Storage can be unavailable in private browsing; in-memory state still works.
  }
}

function PreviewSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-10 w-64 max-w-full" />
      <Skeleton className="mt-6 h-28 w-full rounded-card" />
      <div className="mt-6 space-y-4">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-44 w-full rounded-card" />
        ))}
      </div>
    </div>
  )
}

function RouteSkeleton({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-page px-4 py-14 sm:px-6" aria-live="polite">
      <Spinner className="text-brand" />
      <p className="mt-3 text-sm text-ink-muted">{label}</p>
    </div>
  )
}

export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const { show } = useToast()

  const [session, setSession] = useState<SessionState | null>(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)

  const [previewDocId, setPreviewDocId] = useState<string | null>(() => readStoredPreviewId())
  const [previewReloadKey, setPreviewReloadKey] = useState(0)
  const [documentSummary, setDocumentSummary] = useState<DocumentSummary | null>(null)
  const [rows, setRows] = useState<DocumentRow[]>([])
  const [issues, setIssues] = useState<IssuesSummary>(EMPTY_ISSUES)
  const [receipt, setReceipt] = useState<PrivacyReceipt | null>(null)
  const [editingRowId, setEditingRowId] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})

  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [privacyError, setPrivacyError] = useState<string | null>(null)
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([])
  const [consentVersion, setConsentVersion] = useState('2026-12-27')

  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<string | null>(null)
  const [deleteAccountDialog, setDeleteAccountDialog] = useState(false)
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('')

  const sessionRef = useRef<SessionState | null>(null)
  sessionRef.current = session

  const clearDocumentState = useCallback(() => {
    setPreviewDocId(null)
    storePreviewId(null)
    setDocumentSummary(null)
    setRows([])
    setIssues(EMPTY_ISSUES)
    setReceipt(null)
    setEditingRowId(null)
    setEdits({})
  }, [])

  const refreshPrivacy = useCallback(
    async (token: string, silent = false) => {
      if (!token) return
      if (!silent) {
        setActionLoading(true)
        setPrivacyError(null)
      }
      try {
        const summary = await privacySummary(token)
        setPrivacy(summary)
        setPrivacyError(null)
        setConsentVersion(summary.consent.policy_version)
        try {
          const audit = await getAudit(token, 50)
          setAuditEvents(audit.events)
        } catch {
          setAuditEvents([])
        }
      } catch (error) {
        const message =
          error instanceof ApiError ? error.message : 'We could not load your privacy summary.'
        setPrivacyError(message)
        setApiError(message)
        show({ tone: 'danger', title: 'Privacy centre did not load', message })
      } finally {
        if (!silent) setActionLoading(false)
      }
    },
    [show],
  )

  // Check for an existing session once, then poll quietly without disturbing the user.
  useEffect(() => {
    let active = true
    const load = async (initial: boolean) => {
      try {
        const data = await getMe(sessionRef.current?.csrf_token || '')
        if (!active) return
        sessionRef.current = data
        setSession((prev) =>
          prev &&
          prev.mode === data.mode &&
          prev.expires_at === data.expires_at &&
          prev.csrf_token === data.csrf_token &&
          prev.user?.email === data.user?.email
            ? prev
            : data,
        )
      } catch (error) {
        if (!active) return
        if (initial) {
          sessionRef.current = null
          setSession(null)
          clearDocumentState()
          clearDemoLoaded()
        } else if (error instanceof ApiError && error.status === 401) {
          sessionRef.current = null
          setSession(null)
          setPrivacy(null)
          setPrivacyError(null)
          setAuditEvents([])
          clearDocumentState()
          clearDemoLoaded()
        }
      } finally {
        if (initial && active) setSessionChecked(true)
      }
    }
    void load(true)
    const timer = setInterval(() => void load(false), 30 * 1000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [clearDocumentState])

  // Clear a page-level error once the user moves to another screen.
  useEffect(() => {
    setApiError(null)
    if (location.pathname !== '/privacy-centre') {
      setPrivacyError(null)
    }
  }, [location.pathname])

  // Keep the consent version used by uploads in step with the server.
  useEffect(() => {
    if (!session) return
    let active = true
    privacySummary(session.csrf_token)
      .then((summary) => {
        if (active) setConsentVersion(summary.consent.policy_version)
      })
      .catch(() => {
        // Upload falls back to the default version; individual actions surface their own errors.
      })
    return () => {
      active = false
    }
  }, [session])

  // Load privacy details when entering the privacy centre.
  useEffect(() => {
    if (!session || location.pathname !== '/privacy-centre') return
    void refreshPrivacy(session.csrf_token)
  }, [location.pathname, session, refreshPrivacy])

  // Reload an open preview after a page refresh, or when opened from the privacy centre.
  useEffect(() => {
    if (location.pathname !== '/preview' || !session || !previewDocId) return
    if (documentSummary?.id === previewDocId) return
    let active = true
    setApiError(null)
    const loadPreview = async () => {
      try {
        const [document, rowList] = await Promise.all([
          getDocument(previewDocId, session.csrf_token),
          listRows(previewDocId, null, session.csrf_token),
        ])
        if (!active) return
        setDocumentSummary(document.document)
        setIssues(document.issues_summary)
        setRows(rowList.rows)
        setReceipt(null)
        setEditingRowId(null)
        setEdits({})
      } catch (error) {
        if (!active) return
        setApiError(
          error instanceof ApiError
            ? error.message
            : 'We could not open that document. It may have expired or been deleted.',
        )
      }
    }
    void loadPreview()
    return () => {
      active = false
    }
  }, [
    location.pathname,
    session,
    previewDocId,
    documentSummary?.id,
    previewReloadKey,
  ])

  const startPrivate = useCallback(async () => {
    if (actionLoading) return
    setActionLoading(true)
    setApiError(null)
    try {
      const data = await startPrivateSession('')
      sessionRef.current = data
      setSession(data)
      navigate('/upload')
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not start a private session. Please try again.'
      setApiError(message)
      show({ tone: 'danger', title: "Couldn't start a session", message })
    } finally {
      setActionLoading(false)
    }
  }, [actionLoading, navigate, show])

  const handleUploaded = useCallback(
    (response: UploadResponse) => {
      setApiError(null)
      setPreviewDocId(response.document.id)
      storePreviewId(response.document.id)
      setDocumentSummary(response.document)
      setRows(response.rows)
      setIssues(response.issues_summary)
      setReceipt(response.privacy_receipt)
      setEditingRowId(null)
      setEdits({})
      navigate('/preview')
      show({
        tone: 'success',
        title: 'Statement read',
        message: 'Your file was processed in memory and never stored.',
      })
    },
    [navigate, show],
  )

  const handleSaveRow = useCallback(
    async (rowId: string) => {
      if (!previewDocId || !session) return
      setActionLoading(true)
      setApiError(null)
      try {
        const response = await patchRow(
          previewDocId,
          rowId,
          { cells: edits },
          session.csrf_token,
        )
        const rowList = await listRows(previewDocId, null, session.csrf_token)
        setDocumentSummary(response.document)
        setRows(rowList.rows)
        setIssues(response.issues_summary)
        setEditingRowId(null)
        setEdits({})
        show({ tone: 'success', title: 'Row saved' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'We could not save that row.'
        setApiError(message)
        show({ tone: 'danger', title: 'Save failed', message })
      } finally {
        setActionLoading(false)
      }
    },
    [previewDocId, session, edits, show],
  )

  const handleSkipRow = useCallback(
    async (rowId: string) => {
      if (!previewDocId || !session) return
      setActionLoading(true)
      setApiError(null)
      try {
        const response = await patchRow(
          previewDocId,
          rowId,
          { status: 'skipped' },
          session.csrf_token,
        )
        const rowList = await listRows(previewDocId, null, session.csrf_token)
        setDocumentSummary(response.document)
        setRows(rowList.rows)
        setIssues(response.issues_summary)
        show({ tone: 'success', title: 'Row skipped', message: 'It will be left out of matching.' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'We could not skip that row.'
        setApiError(message)
        show({ tone: 'danger', title: 'Skip failed', message })
      } finally {
        setActionLoading(false)
      }
    },
    [previewDocId, session, show],
  )

  const handleConfirm = useCallback(async () => {
    if (!previewDocId || !session || issues.errors > 0) return
    setActionLoading(true)
    setApiError(null)
    try {
      const response = await confirmDocument(previewDocId, session.csrf_token)
      const rowList = await listRows(previewDocId, null, session.csrf_token)
      setDocumentSummary(response.document)
      setRows(rowList.rows)
      setIssues(response.issues_summary)
      show({ tone: 'success', title: 'Statement confirmed' })
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'We could not confirm that document.'
      setApiError(message)
      show({ tone: 'danger', title: 'Confirm failed', message })
    } finally {
      setActionLoading(false)
    }
  }, [previewDocId, session, issues.errors, show])

  const requestDeleteDocument = useCallback((documentId: string) => {
    setConfirmDeleteTarget(documentId)
  }, [])

  const executeDeleteDocument = useCallback(async () => {
    const target = confirmDeleteTarget
    if (!target || !session) return
    setActionLoading(true)
    try {
      await deleteDocument(target, session.csrf_token, true)
      const wasOpen = previewDocId === target || documentSummary?.id === target
      if (wasOpen) {
        clearDocumentState()
        if (location.pathname === '/preview') navigate('/upload')
      }
      setConfirmDeleteTarget(null)
      if (privacy) void refreshPrivacy(session.csrf_token, true)
      show({ tone: 'success', title: 'Document deleted' })
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'We could not delete that document.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setActionLoading(false)
    }
  }, [
    confirmDeleteTarget,
    session,
    previewDocId,
    documentSummary?.id,
    clearDocumentState,
    location.pathname,
    navigate,
    privacy,
    refreshPrivacy,
    show,
  ])

  const handleOpenDocument = useCallback(
    (documentId: string) => {
      setApiError(null)
      setDocumentSummary(null)
      setRows([])
      setIssues(EMPTY_ISSUES)
      setReceipt(null)
      setEditingRowId(null)
      setEdits({})
      setPreviewDocId(documentId)
      storePreviewId(documentId)
      navigate('/preview')
    },
    [navigate],
  )

  const handleDeleteAll = useCallback(async () => {
    if (!session) return
    setActionLoading(true)
    setApiError(null)
    try {
      await deleteAllData(session.csrf_token)
      clearDocumentState()
      clearDemoLoaded()
      await refreshPrivacy(session.csrf_token, true)
      show({ tone: 'success', title: 'All data deleted' })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'We could not delete your data.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setActionLoading(false)
    }
  }, [session, clearDocumentState, refreshPrivacy, show])

  const handleRegister = useCallback(
    async (email: string, password: string) => {
      setActionLoading(true)
      setApiError(null)
      try {
        const data = await registerAccount(email, password, session?.csrf_token || '')
        sessionRef.current = data
        setSession(data)
        await refreshPrivacy(data.csrf_token, true)
        show({ tone: 'success', title: 'Account created' })
      } catch (error) {
        const message =
          error instanceof ApiError ? error.message : 'We could not create that account.'
        setApiError(message)
        show({ tone: 'danger', title: 'Account not created', message })
      } finally {
        setActionLoading(false)
      }
    },
    [session, refreshPrivacy, show],
  )

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      setActionLoading(true)
      setApiError(null)
      try {
        const data = await loginAccount(email, password, session?.csrf_token || '')
        sessionRef.current = data
        setSession(data)
        await refreshPrivacy(data.csrf_token, true)
        show({ tone: 'success', title: 'Signed in' })
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'We could not sign you in.'
        setApiError(message)
        show({ tone: 'danger', title: 'Sign in failed', message })
      } finally {
        setActionLoading(false)
      }
    },
    [session, refreshPrivacy, show],
  )

  const handleLogout = useCallback(async () => {
    if (!session) return
    setActionLoading(true)
    try {
      await logout(session.csrf_token)
      sessionRef.current = null
      setSession(null)
      clearDocumentState()
      clearDemoLoaded()
      setPrivacy(null)
      setPrivacyError(null)
      setAuditEvents([])
      setApiError(null)
      navigate('/')
      show({ tone: 'success', title: 'Session ended', message: 'Your session data was deleted.' })
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'We could not end the session. Try again.'
      setApiError(message)
      show({ tone: 'danger', title: 'Could not end session', message })
    } finally {
      setActionLoading(false)
    }
  }, [session, clearDocumentState, navigate, show])

  const handleDeleteAccount = useCallback(() => {
    if (!session) return
    setDeleteAccountPassword('')
    setDeleteAccountDialog(true)
  }, [session])

  const executeDeleteAccount = useCallback(async () => {
    if (!session) return
    setActionLoading(true)
    try {
      await deleteAccount(deleteAccountPassword, session.csrf_token)
      sessionRef.current = null
      setSession(null)
      clearDocumentState()
      clearDemoLoaded()
      setPrivacy(null)
      setPrivacyError(null)
      setAuditEvents([])
      setDeleteAccountDialog(false)
      setDeleteAccountPassword('')
      navigate('/')
      show({ tone: 'success', title: 'Account deleted' })
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'We could not delete that account.'
      setApiError(message)
      show({ tone: 'danger', title: 'Delete failed', message })
    } finally {
      setActionLoading(false)
    }
  }, [
    session,
    deleteAccountPassword,
    clearDocumentState,
    navigate,
    show,
  ])

  const handleLoadSample = useCallback(async (): Promise<boolean> => {
    if (demoBusy) return false
    setDemoBusy(true)
    setApiError(null)
    try {
      let activeSession = sessionRef.current
      let token = activeSession?.csrf_token || ''
      if (!activeSession) {
        activeSession = await startPrivateSession('')
        sessionRef.current = activeSession
        setSession(activeSession)
        token = activeSession.csrf_token
      }

      let version = consentVersion
      try {
        const summary = await privacySummary(token)
        version = summary.consent.policy_version
        setConsentVersion(version)
      } catch {
        // Use the last known consent version; upload will surface any error.
      }

      const [bankResponse, upiResponse] = await Promise.all([
        fetch('/demo/sample-bank.xlsx'),
        fetch('/demo/sample-upi.pdf'),
      ])
      if (!bankResponse.ok || !upiResponse.ok) {
        throw new Error('We could not load the sample files. Please try again.')
      }
      const [bankBlob, upiBlob] = await Promise.all([
        bankResponse.blob(),
        upiResponse.blob(),
      ])
      const bankFile = new File([bankBlob], 'sample-bank.xlsx', {
        type:
          bankBlob.type ||
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const upiFile = new File([upiBlob], 'sample-upi.pdf', {
        type: upiBlob.type || 'application/pdf',
      })

      const bankUpload = await uploadDocument(
        bankFile,
        'bank_statement',
        'auto',
        version,
        token,
      )
      const upiUpload = await uploadDocument(
        upiFile,
        'upi_report',
        'auto',
        version,
        token,
      )
      await Promise.all([
        confirmDocument(bankUpload.document.id, token),
        confirmDocument(upiUpload.document.id, token),
      ])
      await createReconciliation(
        bankUpload.document.id,
        upiUpload.document.id,
        2,
        token,
      )
      markDemoLoaded()
      show({
        tone: 'success',
        title: 'Synthetic sample loaded',
        message: 'Made-up HDFC and Google Pay statements were processed through the normal upload and match flow.',
      })
      navigate('/reconcile', { state: { sample: true } })
      return true
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'We could not load the sample data.'
      setApiError(message)
      show({ tone: 'danger', title: "Couldn't load the sample", message })
      return false
    } finally {
      setDemoBusy(false)
    }
  }, [demoBusy, consentVersion, navigate, show])

  if (!sessionChecked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper p-6 text-center text-ink">
        <Spinner size="lg" className="text-brand" />
        <p className="font-display text-xl font-semibold text-ink">Waking up the server…</p>
        <p className="max-w-sm text-sm text-ink-muted">
          If Hisaab has been idle, this can take a few seconds.
        </p>
      </div>
    )
  }

  const requireSession = (element: ReactNode) =>
    session ? element : <Navigate to="/" replace />

  const previewRoute = () => {
    if (!session) return <Navigate to="/" replace />
    if (previewDocId && documentSummary?.id !== previewDocId) {
      if (apiError) {
        return (
          <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
            <Alert tone="danger" title="We couldn't open that statement">
              <p>{apiError}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setApiError(null)
                    setPreviewReloadKey((value) => value + 1)
                  }}
                >
                  Try again
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    clearDocumentState()
                    navigate('/upload')
                  }}
                >
                  Upload a statement
                </Button>
              </div>
            </Alert>
          </div>
        )
      }
      return <PreviewSkeleton />
    }
    if (!documentSummary) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
            <p className="font-display text-xl font-semibold text-ink">
              No statement is open right now
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
              Upload a statement to check the rows we read, or open a saved document from the
              Privacy centre.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={() => navigate('/upload')}>Upload a statement</Button>
              <Button variant="outline" onClick={() => navigate('/privacy-centre')}>
                Privacy centre
              </Button>
            </div>
          </div>
        </div>
      )
    }
    return (
      <PreviewView
        documentSummary={documentSummary}
        issues={issues}
        rows={rows}
        receipt={receipt}
        apiError={apiError}
        loading={actionLoading}
        editingRowId={editingRowId}
        edits={edits}
        setEditingRowId={setEditingRowId}
        setEdits={setEdits}
        onSaveRow={(rowId) => void handleSaveRow(rowId)}
        onSkipRow={handleSkipRow}
        onConfirm={() => void handleConfirm()}
        onRequestDelete={() => requestDeleteDocument(documentSummary.id)}
      />
    )
  }

  const trustBack = session ? '/privacy-centre' : '/'

  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Navbar
        session={session}
        onStartPrivate={() => void startPrivate()}
        onLogout={() => void handleLogout()}
      />

      <main id="main-content" className="flex-1">
        <Routes>
          <Route
            path="/"
            element={
              session ? (
                <Navigate to="/upload" replace />
              ) : (
                <LandingPage
                  onStartPrivate={() => void startPrivate()}
                  apiError={apiError}
                  loading={actionLoading}
                  sampleBusy={demoBusy}
                  onLoadSample={handleLoadSample}
                />
              )
            }
          />

          <Route
            path="/upload"
            element={requireSession(
              session ? (
                <UploadView
                  csrf={session.csrf_token}
                  consentVersion={consentVersion}
                  onUploaded={handleUploaded}
                />
              ) : null,
            )}
          />

          <Route path="/preview" element={previewRoute()} />

          <Route
            path="/reconcile"
            element={requireSession(session ? <ReconcileView csrf={session.csrf_token} /> : null)}
          />

          <Route
            path="/dashboard"
            element={requireSession(
              session ? (
                <Suspense fallback={<RouteSkeleton label="Loading your dashboard…" />}>
                  <DashboardView csrf={session.csrf_token} />
                </Suspense>
              ) : null,
            )}
          />

          <Route
            path="/categories"
            element={requireSession(
              session ? <CategoriesView csrf={session.csrf_token} /> : null,
            )}
          />

          <Route
            path="/privacy-centre"
            element={requireSession(
              session ? (
                <PrivacyCentre
                  privacy={privacy}
                  auditEvents={auditEvents}
                  session={session}
                  apiError={privacyError}
                  loading={actionLoading || (!privacy && !privacyError)}
                  onRefresh={() => void refreshPrivacy(session.csrf_token)}
                  onOpenDocument={handleOpenDocument}
                  onDeleteDocument={requestDeleteDocument}
                  onDeleteAll={handleDeleteAll}
                  onRegister={handleRegister}
                  onLogin={handleLogin}
                  onLogout={() => void handleLogout()}
                  onDeleteAccount={handleDeleteAccount}
                />
              ) : null,
            )}
          />

          <Route
            path="/privacy"
            element={
              <PrivacyView
                csrf={session?.csrf_token || ''}
                onBack={() => navigate(trustBack)}
              />
            }
          />
          <Route
            path="/security"
            element={<SecurityView onBack={() => navigate(trustBack)} />}
          />
          <Route path="/terms" element={<TermsView onBack={() => navigate(trustBack)} />} />
          <Route
            path="*"
            element={
              <div className="mx-auto max-w-page px-4 py-20 text-center sm:px-6">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
                  Not found
                </p>
                <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
                  That page doesn't exist
                </h1>
                <p className="mx-auto mt-3 max-w-md text-sm text-ink-muted">
                  The link may be old, or the page may have moved.
                </p>
                <Link
                  to={session ? '/upload' : '/'}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-control bg-brand px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-deep"
                >
                  {session ? 'Go to upload' : 'Go to the home page'}
                </Link>
              </div>
            }
          />
        </Routes>
      </main>

      <Footer />

      <Dialog
        open={confirmDeleteTarget !== null}
        onClose={() => {
          if (!actionLoading) setConfirmDeleteTarget(null)
        }}
        title="Delete this document?"
        description="This deletes the document and the rows we read from it. Any reconciliation run built from it is removed too. This cannot be undone."
      >
        <Button
          variant="outline"
          disabled={actionLoading}
          onClick={() => setConfirmDeleteTarget(null)}
        >
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={actionLoading}
          onClick={() => void executeDeleteDocument()}
        >
          Delete document
        </Button>
      </Dialog>

      <Dialog
        open={deleteAccountDialog}
        onClose={() => {
          if (!actionLoading) setDeleteAccountDialog(false)
        }}
        title="Delete your account?"
        description="This removes your account, sessions, consent records and all financial data. Enter your password to confirm. This cannot be undone."
      >
        <div className="w-full text-left">
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            value={deleteAccountPassword}
            onChange={(event) => setDeleteAccountPassword(event.target.value)}
            disabled={actionLoading}
          />
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              disabled={actionLoading}
              onClick={() => setDeleteAccountDialog(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={actionLoading}
              disabled={!deleteAccountPassword}
              onClick={() => void executeDeleteAccount()}
            >
              Delete account
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
