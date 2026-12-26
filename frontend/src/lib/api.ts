export interface SessionState {
  mode: 'private' | 'account'
  expires_at: string
  csrf_token: string
  user?: { email: string }
}

export interface DocumentSummary {
  id: string
  kind: string
  provider: string
  period_start: string | null
  period_end: string | null
  account_masked: string | null
  status: string
  row_count: number
  parser_id: string
  parser_version: string
  ruleset_version: string
  created_at: string
  expires_at: string | null
}

export interface RowCheck {
  rule_id: string
  code: string
  severity: string
  message: string
  fields: string[]
}

export interface DocumentRow {
  id: string
  row_index: number
  ordinal: number
  status: string
  cells: Record<string, string>
  checks: RowCheck[]
}

export interface IssuesSummary {
  errors: number
  warnings: number
  flagged_rows: number
  total_rows: number
  balance_chain: string
}

export interface PrivacyReceipt {
  generated_at: string
  generated_at_ist: string
  document_id: string
  file: { kind: string; provider: string; size_bytes: number; size_kb: number }
  read: { rows: number; period_start: string | null; period_end: string | null }
  stored: { documents: number; import_rows: number; transactions: number }
  not_stored: string[]
  account_masked: string | null
  expires_at: string | null
}

export interface UploadResponse {
  document: DocumentSummary
  rows: DocumentRow[]
  issues_summary: IssuesSummary
  privacy_receipt: PrivacyReceipt
}

export interface PrivacySummary {
  mode: string
  session_expires_at: string | null
  data_expires_at: string | null
  region: string
  subprocessors: Array<{ name: string; purpose: string; region: string }>
  retention: { private_session_ttl_hours: number; account_retention_days: number; account_session_ttl_days: number }
  counts: Record<string, number>
  documents: DocumentSummary[]
  consent: { policy_version: string; purpose: string; active: boolean; granted_at: string | null }
  consent_history: Array<{
    id: string; policy_version: string; purpose: string; granted_at: string; withdrawn_at: string | null
  }>
  user?: { email: string }
}

export interface AuditEvent {
  id: string
  action: string
  entity_type: string
  entity_id: string | null
  detail: Record<string, unknown>
  created_at: string
}

export class ApiError extends Error {
  code: string
  status: number
  details?: Record<string, unknown>
  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

async function parseJson<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return null
  try {
    return (await response.json()) as T
  } catch {
    return null
  }
}

export async function apiFetch<T>(
  path: string,
  {
    method = 'GET',
    body,
    headers = {},
    needsCsrf = false,
    csrf = '',
  }: {
    method?: string
    body?: unknown
    headers?: Record<string, string>
    needsCsrf?: boolean
    csrf?: string
  } = {}
): Promise<T> {
  const requestHeaders: Record<string, string> = { ...headers }
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders['Content-Type'] = 'application/json'
  }
  if (needsCsrf && csrf) {
    requestHeaders['X-CSRF-Token'] = csrf
  }

  const response = await fetch(path, {
    method,
    headers: requestHeaders,
    credentials: 'include',
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  })

  const data = await parseJson<{ error?: { code?: string; message?: string; details?: Record<string, unknown> } }>(response)
  if (!response.ok) {
    const error = data?.error || {}
    throw new ApiError(
      error.code || 'request_failed',
      error.message || `Request failed with status ${response.status}`,
      response.status,
      error.details
    )
  }
  return data as T
}

export interface HealthResponse {
  status: string
  service: string
  version: string
  environment: string
  ruleset_version: string
}

export function getHealth() {
  return apiFetch<HealthResponse>('/api/health')
}

export function getMe(csrf?: string) {
  return apiFetch<SessionState>('/api/auth/me', { needsCsrf: true, csrf })
}

export function startPrivateSession(csrf?: string) {
  return apiFetch<SessionState>('/api/session/private', { method: 'POST', needsCsrf: true, csrf })
}

export function registerAccount(email: string, password: string, csrf: string) {
  return apiFetch<SessionState>('/api/auth/register', {
    method: 'POST',
    body: { email, password },
    needsCsrf: true,
    csrf,
  })
}

export function loginAccount(email: string, password: string, csrf: string) {
  return apiFetch<SessionState>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    needsCsrf: true,
    csrf,
  })
}

export function logout(csrf: string) {
  return apiFetch('/api/auth/logout', { method: 'POST', needsCsrf: true, csrf })
}

export function uploadDocument(
  file: File,
  kind: string,
  provider: string,
  consentVersion: string,
  csrf: string
) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('kind', kind)
  formData.append('provider', provider)
  formData.append('consent_version', consentVersion)
  return apiFetch<UploadResponse>('/api/documents', {
    method: 'POST',
    body: formData,
    needsCsrf: true,
    csrf,
  })
}

export function getDocument(documentId: string, csrf: string) {
  return apiFetch<{ document: DocumentSummary; issues_summary: IssuesSummary }>(
    `/api/documents/${documentId}`,
    { needsCsrf: true, csrf }
  )
}

export function listRows(documentId: string, statusFilter: string | null, csrf: string) {
  const url = statusFilter
    ? `/api/documents/${documentId}/rows?status=${encodeURIComponent(statusFilter)}`
    : `/api/documents/${documentId}/rows`
  return apiFetch<{ rows: DocumentRow[] }>(url, { needsCsrf: true, csrf })
}

export function patchRow(documentId: string, rowId: string, payload: { cells?: Record<string, unknown>; status?: string }, csrf: string) {
  return apiFetch<{ row: DocumentRow; checks: RowCheck[]; document: DocumentSummary; issues_summary: IssuesSummary }>(
    `/api/documents/${documentId}/rows/${rowId}`,
    { method: 'PATCH', body: payload, needsCsrf: true, csrf }
  )
}

export function confirmDocument(documentId: string, csrf: string) {
  return apiFetch<{ document: DocumentSummary; issues_summary: IssuesSummary }>(
    `/api/documents/${documentId}/confirm`,
    { method: 'POST', needsCsrf: true, csrf }
  )
}

export function deleteDocument(documentId: string, csrf: string, force = false) {
  return apiFetch(`/api/documents/${documentId}${force ? '?force=true' : ''}`, {
    method: 'DELETE',
    needsCsrf: true,
    csrf,
  })
}

export function privacySummary(csrf: string) {
  return apiFetch<PrivacySummary>('/api/privacy/summary', { needsCsrf: true, csrf })
}

export function deleteAllData(csrf: string) {
  return apiFetch<{ deleted: Record<string, number> }>('/api/privacy/delete-all', {
    method: 'POST',
    needsCsrf: true,
    csrf,
  })
}

export function deleteAccount(password: string, csrf: string) {
  return apiFetch('/api/account', { method: 'DELETE', body: { password }, needsCsrf: true, csrf })
}

export function getAudit(csrf: string, limit = 50) {
  return apiFetch<{ events: AuditEvent[] }>(`/api/audit?limit=${limit}`, { needsCsrf: true, csrf })
}
