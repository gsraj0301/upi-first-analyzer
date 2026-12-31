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

export interface CategoryTotal {
  count: number
  debit_paise: number
  credit_paise: number
  net_paise: number
}

export interface DocumentStatsResponse {
  document: DocumentSummary
  issues_summary: IssuesSummary
  stats: {
    transaction_count: number
    debit_total_paise: number
    credit_total_paise: number
    net_paise: number
    category_totals: Record<string, CategoryTotal>
  }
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
      error.message || 'Something went wrong. Please try again.',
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
  csrf: string,
  pdfPassword?: string
) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('kind', kind)
  formData.append('provider', provider)
  formData.append('consent_version', consentVersion)
  if (pdfPassword) {
    formData.append('pdf_password', pdfPassword)
  }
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

export function getDocumentStats(documentId: string, csrf: string) {
  return apiFetch<DocumentStatsResponse>(`/api/documents/${documentId}/stats`, {
    needsCsrf: true,
    csrf,
  })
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

export interface TransactionSummary {
  id: string
  source_side: 'bank' | 'upi' | string
  txn_date: string | null
  txn_time: string | null
  direction: 'debit' | 'credit' | string
  amount_paise: number
  balance_after_paise: number | null
  narration_raw: string
  channel: string
  ref_id: string | null
  ref_quality: string
  vpa: string | null
  counterparty: string | null
  remarks: string | null
  linked_account_hint: string | null
  app_status: string | null
  txn_type: string
  is_fee: boolean
  fee_type: string | null
  category_id: string | null
  category_source: string | null
  category_rule: string | null
}

export interface FeeFinding {
  id: string
  run_id: string
  transaction_id: string
  fee_type: string
  rule_id: string | null
  detected_amount_paise: number
  expected_gst_paise: number | null
  linked_transaction_id: string | null
  status: string
  explanation: string
  created_at: string
}

export interface SubscriptionFinding {
  id: string
  run_id: string
  transaction_id: string
  subscription_type: string
  rule_id: string | null
  matched_pattern: string | null
  occurrence_count: number
  first_date: string | null
  last_date: string | null
  avg_gap_days: number
  avg_amount_paise: number
  total_paise: number
  monthly_paise: number
  annual_paise: number
  member_transaction_ids: string[]
  status: string
  explanation: string
  created_at: string
}

export interface RunStats {
  group_count?: number
  group_types?: Record<string, number>
  open_by_reason?: Record<string, number>
  auto_groups?: number
  suggested_groups?: number
  accepted_groups?: number
  rejected_groups?: number
  open_count?: number
  fee_finding_count?: number
  subscription_finding_count?: number
  subscription_monthly_paise?: number
  subscription_annual_paise?: number
  ruleset_version?: string
  window_days?: number
  refund_window_days?: number
  warnings?: string[]
  category_totals?: Record<string, Record<string, number>>
  [key: string]: unknown
}

export interface RunSummary {
  id: string
  bank_document_id: string
  upi_document_id: string
  window_days: number
  refund_window_days: number
  ruleset_version: string
  stats: RunStats
  created_at: string
}

export interface RunDetail extends RunSummary {
  group_count: number
  group_counts: Record<string, number>
  fee_findings: FeeFinding[]
  subscription_findings: SubscriptionFinding[]
}

export interface GroupMember {
  transaction_id: string
  side: string
  role: string
  txn: TransactionSummary | null
}

export interface GroupEvidence {
  id: string
  transaction_id: string | null
  side: string
  quote: string
  rule_explanation: string
  calculation: Record<string, unknown>
}

export interface MatchGroup {
  id: string
  run_id: string
  type: string
  rule_id: string | null
  rule_version: string | null
  status: string
  reason_code: string | null
  score: number | null
  explanation: string
  calc: Record<string, unknown>
  sort_order: number
  created_at: string
  decided_at: string | null
  members: GroupMember[]
  evidence: GroupEvidence[]
}

export interface CategoryDef {
  id: string
  label: string
}

export interface UserCategoryRule {
  id: string
  field: string
  pattern: string
  category_id: string
  priority: number
  created_at: string
}

export interface CategoriesResponse {
  ruleset_version: string
  categories: CategoryDef[]
  user_rules: UserCategoryRule[]
  category_summary: { counts: Record<string, number> }
}

export interface CategoryPatchResponse {
  transaction: TransactionSummary
  category_summary: { counts: Record<string, number> }
  saved_rule: UserCategoryRule | null
}

export function createReconciliation(
  bankDocumentId: string,
  upiDocumentId: string,
  windowDays: number | undefined,
  csrf: string
) {
  return apiFetch<RunDetail>('/api/reconciliations', {
    method: 'POST',
    body: {
      bank_document_id: bankDocumentId,
      upi_document_id: upiDocumentId,
      window_days: windowDays,
    },
    needsCsrf: true,
    csrf,
  })
}

export function listReconciliations(csrf: string) {
  return apiFetch<{ runs: RunSummary[] }>('/api/reconciliations', { needsCsrf: true, csrf })
}

export function getReconciliation(runId: string, csrf: string) {
  return apiFetch<RunDetail>(`/api/reconciliations/${runId}`, { needsCsrf: true, csrf })
}

export function listGroups(
  runId: string,
  filters: { type?: string; status?: string; reason?: string },
  csrf: string
) {
  const params = new URLSearchParams()
  if (filters.type) params.set('type', filters.type)
  if (filters.status) params.set('status', filters.status)
  if (filters.reason) params.set('reason', filters.reason)
  const suffix = params.toString()
  return apiFetch<{ run_id: string; count: number; groups: MatchGroup[] }>(
    `/api/reconciliations/${runId}/groups${suffix ? `?${suffix}` : ''}`,
    { needsCsrf: true, csrf }
  )
}

export function decideGroup(groupId: string, decision: 'accept' | 'reject', csrf: string) {
  return apiFetch<MatchGroup>(`/api/groups/${groupId}/decision`, {
    method: 'POST',
    body: { decision },
    needsCsrf: true,
    csrf,
  })
}

export function listTransactions(csrf: string) {
  return apiFetch<{ count: number; transactions: TransactionSummary[] }>('/api/transactions', {
    needsCsrf: true,
    csrf,
  })
}

export function getCategories(csrf: string) {
  return apiFetch<CategoriesResponse>('/api/categories', { needsCsrf: true, csrf })
}

export function listCategoryRules(csrf: string) {
  return apiFetch<{ rules: UserCategoryRule[] }>('/api/category-rules', { needsCsrf: true, csrf })
}

export function createCategoryRule(
  payload: { field: string; pattern: string; category_id: string; priority?: number },
  csrf: string
) {
  return apiFetch<UserCategoryRule>('/api/category-rules', {
    method: 'POST',
    body: payload,
    needsCsrf: true,
    csrf,
  })
}

export function deleteCategoryRule(ruleId: string, csrf: string) {
  return apiFetch(`/api/category-rules/${ruleId}`, { method: 'DELETE', needsCsrf: true, csrf })
}

export function patchTransactionCategory(
  transactionId: string,
  payload: { category_id: string; save_rule?: { field: string; pattern: string } },
  csrf: string
) {
  return apiFetch<CategoryPatchResponse>(`/api/transactions/${transactionId}/category`, {
    method: 'PATCH',
    body: payload,
    needsCsrf: true,
    csrf,
  })
}
