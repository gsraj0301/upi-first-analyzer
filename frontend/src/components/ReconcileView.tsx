import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  createReconciliation,
  decideGroup,
  getReconciliation,
  listGroups,
  listReconciliations,
  privacySummary,
  type DocumentSummary,
  type FeeFinding,
  type MatchGroup,
  type RunDetail,
  type RunSummary,
  type SubscriptionFinding,
} from '../lib/api'
import { Button, Card, CardBody } from './ui'
import { formatInr, formatDate } from '../lib/format'

type TabKey = 'exact' | 'suggested' | 'open' | 'fees' | 'subscriptions'

const REASON_LABELS: Record<string, string> = {
  O01: 'Failed UPI payment',
  O02: 'Pending UPI payment',
  O03: 'Unlinked payment (different account)',
  O04: 'Duplicate/overlap',
  O05: 'Non-UPI bank transaction',
  O06: 'Reference matched but amount differs',
  O07: 'Likely match outside date window',
  O08: 'Ambiguous candidates',
  O09: 'UPI-only transaction',
  O10: 'Bank UPI transaction with no matching UPI row',
  O99: 'Unexplained remainder',
}

const STATUS_STYLES: Record<string, string> = {
  auto: 'bg-hisaab-teal-tint text-hisaab-teal border-hisaab-border',
  suggested: 'bg-hisaab-amber-bg text-hisaab-amber border-hisaab-border',
  accepted: 'bg-hisaab-teal-tint text-hisaab-teal border-hisaab-border',
  rejected: 'bg-hisaab-problem-bg text-hisaab-problem border-hisaab-border',
}

function formatTime(value: string | null) {
  return formatDate(value)
}

function calcValue(key: string, value: unknown) {
  if (typeof value === 'number' && key.endsWith('_paise')) return formatInr(value)
  if (typeof value === 'object' && value !== null) return JSON.stringify(value)
  return String(value)
}

function GroupCard({
  group,
  expanded,
  onToggle,
  onDecision,
  busy,
}: {
  group: MatchGroup
  expanded: boolean
  onToggle: () => void
  onDecision: (group: MatchGroup, decision: 'accept' | 'reject') => void
  busy: boolean
}) {
  const statusClass = STATUS_STYLES[group.status] || 'bg-hisaab-paper text-hisaab-ink border-hisaab-border'
  const title = group.type === 'open' ? `${group.reason_code || 'O99'} · ${REASON_LABELS[group.reason_code || 'O99'] || group.type}` : group.type.replace(/_/g, ' ')
  return (
    <article className="rounded-xl border border-hisaab-border bg-white p-4" data-testid={`group-${group.type}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold capitalize">{title}</h3>
          <span className="rounded-md bg-hisaab-paper px-2 py-0.5 text-xs font-mono text-hisaab-muted">
            {group.rule_id || '—'}
          </span>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass}`}>
            Status: {group.status}
          </span>
          {group.score !== null && (
            <span className="rounded-md bg-hisaab-paper px-2 py-0.5 text-xs text-hisaab-muted">
              Score {group.score}
            </span>
          )}
        </div>
        {tokenValue(group) !== null && (
          <span className="font-mono text-sm font-semibold tabular-nums">{tokenValue(group)}</span>
        )}
      </div>
      <p className="mt-2 text-sm text-hisaab-ink">{group.explanation}</p>
      <div className="mt-3 space-y-2">
        {group.members.map((member) => (
          <div key={member.transaction_id} className="rounded-lg border border-hisaab-border bg-hisaab-paper p-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-hisaab-muted">
                {member.side} · {member.role}
              </span>
              {member.txn && (
                <span className={`tabular-nums ${member.txn.direction === 'credit' ? 'font-semibold text-hisaab-teal' : 'font-semibold text-hisaab-ink'}`}>
                  {member.txn.direction === 'credit' ? '+' : '−'}
                  {formatInr(member.txn.amount_paise)}
                </span>
              )}
            </div>
            {member.txn ? (
              <>
                <p className="mt-1 break-words text-hisaab-ink">{member.txn.narration_raw}</p>
                <p className="mt-1 text-xs text-hisaab-muted">
                  {member.txn.txn_date || '—'} · {member.txn.channel}
                  {member.txn.counterparty ? ` · ${member.txn.counterparty}` : ''}
                  {member.txn.vpa ? ` · ${member.txn.vpa}` : ''}
                  {member.txn.ref_id ? ` · ref ${member.txn.ref_id}` : ''}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-hisaab-muted">{member.transaction_id}</p>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? 'Hide evidence' : 'View evidence'}
        </Button>
        {group.status === 'suggested' && (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => onDecision(group, 'accept')}
            >
              Accept
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onDecision(group, 'reject')}
            >
              Reject
            </Button>
          </>
        )}
      </div>
      {expanded && (
        <section
          aria-label="Evidence"
          className="mt-3 rounded-lg border border-hisaab-border bg-hisaab-paper p-3 text-xs text-hisaab-ink"
        >
          <h4 className="mb-2 text-sm font-semibold text-hisaab-ink">Evidence</h4>
          <p className="mb-2">
            <span className="font-semibold">Rule:</span> {group.rule_id || '—'} (ruleset{' '}
            {group.rule_version || '—'}), status {group.status}
            {group.decided_at ? `, decided ${formatTime(group.decided_at)}` : ''}
          </p>
          <div className="space-y-2">
            {group.evidence.map((item) => (
              <div key={item.id} className="rounded-md border border-hisaab-border bg-white p-2">
                <p className="font-semibold text-hisaab-ink">
                  {item.side} source line{item.transaction_id ? ` · ${item.transaction_id.slice(0, 8)}…` : ''}
                </p>
                <p className="mt-1 break-words">{item.quote}</p>
                <p className="mt-1 text-hisaab-muted">{item.rule_explanation}</p>
                {Object.keys(item.calculation).length > 0 && (
                  <dl className="mt-1 grid grid-cols-1 gap-x-3 gap-y-0.5 sm:grid-cols-2">
                    {Object.entries(item.calculation).map(([key, value]) => (
                      <div key={key} className="flex justify-between gap-2">
                         <dt className="text-hisaab-muted">{key}</dt>
                        <dd className="font-mono text-hisaab-ink">{calcValue(key, value)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  )
}

function tokenValue(group: MatchGroup): string | null {
  const calc = group.calc
  if (typeof calc.amount_paise === 'number') return formatInr(calc.amount_paise)
  if (typeof calc.bank_amount_paise === 'number') return formatInr(calc.bank_amount_paise)
  if (group.members[0]?.txn) return formatInr(group.members[0].txn.amount_paise)
  return null
}

function FeeCard({ finding }: { finding: FeeFinding }) {
  return (
    <article className="rounded-xl border border-hisaab-border bg-white p-4" data-testid="fee-finding">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-hisaab-amber-bg px-2 py-0.5 text-xs font-mono text-hisaab-amber">
          {finding.rule_id || 'F'}
        </span>
        <h3 className="text-sm font-bold">{finding.fee_type.replace(/_/g, ' ')}</h3>
        <span className="rounded-full border border-hisaab-border bg-hisaab-paper px-2 py-0.5 text-xs font-semibold text-hisaab-muted">
          Status: {finding.status}
        </span>
      </div>
      <p className="mt-2 text-sm tabular-nums text-hisaab-ink">
        Detected {formatInr(finding.detected_amount_paise)}
        {finding.expected_gst_paise !== null
          ? ` · expected GST ${formatInr(finding.expected_gst_paise)}`
          : ''}
      </p>
      <p className="mt-1 text-sm text-hisaab-muted">{finding.explanation}</p>
      {finding.linked_transaction_id && (
        <p className="mt-1 font-mono text-xs text-hisaab-muted">
          Linked GST line: {finding.linked_transaction_id}
        </p>
      )}
    </article>
  )
}

function SubscriptionCard({ finding }: { finding: SubscriptionFinding }) {
  return (
    <article className="rounded-xl border border-hisaab-border bg-white p-4" data-testid="subscription-finding">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-hisaab-fee-bg px-2 py-0.5 text-xs font-mono text-hisaab-fee">
          {finding.rule_id || 'S'}
        </span>
        <h3 className="text-sm font-bold capitalize">{finding.subscription_type.replace(/_/g, ' ')}</h3>
        <span className="rounded-full border border-hisaab-border bg-hisaab-paper px-2 py-0.5 text-xs font-semibold text-hisaab-muted">
          {finding.occurrence_count} occurrence{finding.occurrence_count !== 1 ? 's' : ''}
        </span>
      </div>
      <p className="mt-2 text-sm tabular-nums text-hisaab-ink">
        ₹{(finding.monthly_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/mo · ₹{(finding.annual_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/yr
      </p>
      <p className="mt-1 text-sm text-hisaab-muted">{finding.explanation}</p>
      <p className="mt-1 font-mono text-xs text-hisaab-muted">
        {finding.first_date} to {finding.last_date} · avg gap {finding.avg_gap_days} day(s)
      </p>
    </article>
  )
}

export default function ReconcileView({ csrf }: { csrf: string }) {
  const [documents, setDocuments] = useState<DocumentSummary[]>([])
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [activeRun, setActiveRun] = useState<RunDetail | null>(null)
  const [groups, setGroups] = useState<MatchGroup[]>([])
  const [selectedBank, setSelectedBank] = useState('')
  const [selectedUpi, setSelectedUpi] = useState('')
  const [windowDays, setWindowDays] = useState('2')
  const [tab, setTab] = useState<TabKey>('exact')
  const [reasonFilter, setReasonFilter] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRun = useCallback(
    async (runId: string) => {
      setLoading(true)
      setError(null)
      try {
        const [detail, groupResponse] = await Promise.all([
          getReconciliation(runId, csrf),
          listGroups(runId, {}, csrf),
        ])
        setActiveRun(detail)
        setGroups(groupResponse.groups)
        setExpandedId(null)
        setReasonFilter('')
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not load the reconciliation run.')
      } finally {
        setLoading(false)
      }
    },
    [csrf]
  )

  useEffect(() => {
    let active = true
    const init = async () => {
      setLoading(true)
      setError(null)
      try {
        const [runResponse, privacy] = await Promise.all([
          listReconciliations(csrf),
          privacySummary(csrf),
        ])
        if (!active) return
        setRuns(runResponse.runs)
        setDocuments(privacy.documents)
        if (runResponse.runs.length > 0) {
          const latest = runResponse.runs[0]
          const [detail, groupResponse] = await Promise.all([
            getReconciliation(latest.id, csrf),
            listGroups(latest.id, {}, csrf),
          ])
          if (!active) return
          setActiveRun(detail)
          setGroups(groupResponse.groups)
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Could not load reconciliation setup.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [csrf])

  const bankDocs = useMemo(
    () => documents.filter((doc) => doc.kind === 'bank_statement' && doc.status === 'confirmed'),
    [documents]
  )
  const upiDocs = useMemo(
    () => documents.filter((doc) => doc.kind === 'upi_report' && doc.status === 'confirmed'),
    [documents]
  )
  const effectiveBank = selectedBank || bankDocs[0]?.id || ''
  const effectiveUpi = selectedUpi || upiDocs[0]?.id || ''

  const exactGroups = useMemo(
    () =>
      groups.filter(
        (group) =>
          group.type !== 'open' && (group.status === 'auto' || group.status === 'accepted')
      ),
    [groups]
  )
  const suggestedGroups = useMemo(
    () => groups.filter((group) => group.status === 'suggested'),
    [groups]
  )
  const openGroups = useMemo(
    () => groups.filter((group) => group.type === 'open'),
    [groups]
  )
  const openReasons = useMemo(
    () => Array.from(new Set(openGroups.map((group) => group.reason_code || 'O99'))).sort(),
    [openGroups]
  )
  const visibleGroups = useMemo(() => {
    if (tab === 'exact') return exactGroups
    if (tab === 'suggested') return suggestedGroups
    if (tab === 'open') {
      return reasonFilter
        ? openGroups.filter((group) => (group.reason_code || 'O99') === reasonFilter)
        : openGroups
    }
    return []
  }, [tab, exactGroups, suggestedGroups, openGroups, reasonFilter])

  const handleCreate = useCallback(async () => {
    if (!effectiveBank || !effectiveUpi) {
      setError('Upload and confirm one bank statement and one UPI report first.')
      return
    }
    const parsedWindow = Number(windowDays)
    if (!Number.isInteger(parsedWindow) || parsedWindow < 0 || parsedWindow > 7) {
      setError('Match window must be a whole number between 0 and 7 days.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const run = await createReconciliation(effectiveBank, effectiveUpi, parsedWindow, csrf)
      const groupResponse = await listGroups(run.id, {}, csrf)
      setRuns((previous) => [
        {
          id: run.id,
          bank_document_id: run.bank_document_id,
          upi_document_id: run.upi_document_id,
          window_days: run.window_days,
          refund_window_days: run.refund_window_days,
          ruleset_version: run.ruleset_version,
          stats: run.stats,
          created_at: run.created_at,
        },
        ...previous,
      ])
      setActiveRun(run)
      setGroups(groupResponse.groups)
      setExpandedId(null)
      setReasonFilter('')
      setTab('exact')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start reconciliation.')
    } finally {
      setLoading(false)
    }
  }, [csrf, effectiveBank, effectiveUpi, windowDays])

  const handleDecision = useCallback(
    async (group: MatchGroup, decision: 'accept' | 'reject') => {
      if (!activeRun) return
      setLoading(true)
      setError(null)
      try {
        await decideGroup(group.id, decision, csrf)
        const [detail, groupResponse, runResponse] = await Promise.all([
          getReconciliation(activeRun.id, csrf),
          listGroups(activeRun.id, {}, csrf),
          listReconciliations(csrf),
        ])
        setActiveRun(detail)
        setGroups(groupResponse.groups)
        setRuns(runResponse.runs)
        setExpandedId(null)
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not save the decision.')
      } finally {
        setLoading(false)
      }
    },
    [csrf, activeRun]
  )

  const stats = activeRun?.stats
  const warnings = Array.isArray(stats?.warnings) ? (stats?.warnings as string[]) : []

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight mb-2">Reconcile bank and UPI</h1>
      <p className="text-sm text-hisaab-muted mb-6">
        Pick two confirmed documents. Every match and open item carries evidence and its rule ID.
      </p>
      {error && (
        <div role="alert" className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">
          {error}
        </div>
      )}
      <section className="rounded-xl border border-hisaab-border bg-white p-4 mb-6">
        <h3 className="text-sm font-semibold mb-3">New reconciliation</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="reconcile-bank" className="block text-sm font-medium text-hisaab-ink mb-1">
              Bank statement
            </label>
            <select
              id="reconcile-bank"
              value={effectiveBank}
              onChange={(event) => setSelectedBank(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {bankDocs.length === 0 && <option value="">No confirmed bank statement</option>}
              {bankDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.provider} · {doc.period_start || '—'} to {doc.period_end || '—'} · ••••{doc.account_masked || '—'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="reconcile-upi" className="block text-sm font-medium text-hisaab-ink mb-1">
              UPI report
            </label>
            <select
              id="reconcile-upi"
              value={effectiveUpi}
              onChange={(event) => setSelectedUpi(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {upiDocs.length === 0 && <option value="">No confirmed UPI report</option>}
              {upiDocs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.provider} · {doc.period_start || '—'} to {doc.period_end || '—'}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="reconcile-window" className="block text-sm font-medium text-hisaab-ink mb-1">
              Match window (days, 0–7)
            </label>
            <input
              id="reconcile-window"
              type="number"
              min={0}
              max={7}
              value={windowDays}
              onChange={(event) => setWindowDays(event.target.value)}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end">
            <Button
              disabled={loading || !effectiveBank || !effectiveUpi}
              onClick={handleCreate}
              className="w-full"
            >
              {loading ? 'Running…' : 'Run reconciliation'}
            </Button>
          </div>
        </div>
        {runs.length > 0 && (
          <div className="mt-4">
            <label htmlFor="run-history" className="block text-sm font-medium text-hisaab-ink mb-1">
              Run history
            </label>
            <select
              id="run-history"
              value={activeRun?.id || ''}
              onChange={(event) => {
                if (event.target.value) void loadRun(event.target.value)
              }}
              className="block w-full rounded-lg border border-hisaab-border bg-white px-3 py-2 text-sm"
            >
              {runs.map((run) => (
                <option key={run.id} value={run.id}>
                  {formatTime(run.created_at)} · {run.stats.group_count ?? 0} groups · ruleset {run.ruleset_version}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {activeRun && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-hisaab-border bg-white p-3">
              <p className="text-xs text-hisaab-muted">Auto matches</p>
              <p className="text-xl font-bold">{stats?.auto_groups ?? 0}</p>
            </div>
            <div className="rounded-xl border border-hisaab-border bg-white p-3">
              <p className="text-xs text-hisaab-muted">Suggested</p>
              <p className="text-xl font-bold text-hisaab-amber">{stats?.suggested_groups ?? 0}</p>
            </div>
            <div className="rounded-xl border border-hisaab-border bg-white p-3">
              <p className="text-xs text-hisaab-muted">Open items</p>
              <p className="text-xl font-bold text-hisaab-problem">{stats?.open_count ?? 0}</p>
            </div>
            <div className="rounded-xl border border-hisaab-border bg-white p-3">
              <p className="text-xs text-hisaab-muted">Fee findings</p>
              <p className="text-xl font-bold">{activeRun.fee_findings.length}</p>
            </div>
          </div>
          <div className="mb-4 rounded-xl border border-hisaab-border bg-white p-3 text-xs text-hisaab-muted">
            Run {activeRun.id.slice(0, 8)}… · window {activeRun.window_days} day(s) · refund window{' '}
            {activeRun.refund_window_days} day(s) · ruleset {activeRun.ruleset_version} · accepted{' '}
            {Number(stats?.accepted_groups ?? 0)} · rejected {Number(stats?.rejected_groups ?? 0)}
            {warnings.map((warning) => (
              <p key={warning} className="mt-2 rounded-lg bg-hisaab-amber-bg p-2 text-hisaab-amber">
                {warning}
              </p>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Reconciliation results">
            {(
              [
                ['exact', `Exact (${exactGroups.length})`],
                ['suggested', `Suggested (${suggestedGroups.length})`],
                ['open', `Open by reason (${openGroups.length})`],
                ['fees', `Fees (${activeRun.fee_findings.length})`],
                ['subscriptions', `Subscriptions (${activeRun.subscription_findings.length})`],
              ] as Array<[TabKey, string]>
            ).map(([key, label]) => (
              <Button
                key={key}
                variant="outline"
                size="sm"
                role="tab"
                aria-selected={tab === key}
                onClick={() => {
                  setTab(key)
                  if (key !== 'open') setReasonFilter('')
                }}
                className={`${
                  tab === key
                    ? 'bg-primary text-white'
                    : 'text-ink hover:bg-surface'
                }`}
              >
                {label}
              </Button>
            ))}
          </div>

          {tab === 'open' && openReasons.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2" aria-label="Filter by open reason">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReasonFilter('')}
                className={`${
                  reasonFilter === '' ? 'bg-primary text-white' : 'text-ink hover:bg-surface'
                }`}
              >
                All ({openGroups.length})
              </Button>
              {openReasons.map((reason) => (
                <Button
                  key={reason}
                  variant="outline"
                  size="sm"
                  onClick={() => setReasonFilter(reason)}
                  className={`${
                    reasonFilter === reason ? 'bg-primary text-white' : 'text-ink hover:bg-surface'
                  }`}
                >
                  {reason} · {REASON_LABELS[reason] || 'Open item'} ({stats?.open_by_reason?.[reason] ?? openGroups.filter((group) => (group.reason_code || 'O99') === reason).length})
                </Button>
              ))}
            </div>
          )}

          {tab === 'fees' ? (
            <div className="space-y-3">
              {activeRun.fee_findings.length === 0 ? (
                <Card padded>
                  <CardBody className="text-center py-6">
                    <p className="text-sm text-muted">No fee findings in this run.</p>
                  </CardBody>
                </Card>
              ) : (
                activeRun.fee_findings.map((finding) => (
                  <FeeCard key={finding.id} finding={finding} />
                ))
              )}
            </div>
          ) : tab === 'subscriptions' ? (
            <div className="space-y-3">
              {activeRun.subscription_findings.length === 0 ? (
                <Card padded>
                  <CardBody className="text-center py-6">
                    <p className="text-sm text-muted">No hidden subscriptions detected in this run.</p>
                  </CardBody>
                </Card>
              ) : (
                activeRun.subscription_findings.map((finding) => (
                  <SubscriptionCard key={finding.id} finding={finding} />
                ))
              )}
            </div>
          ) : visibleGroups.length === 0 ? (
            <Card padded>
              <CardBody className="text-center py-6">
                <p className="text-sm text-muted">No groups in this view.</p>
              </CardBody>
            </Card>
          ) : (
            <div className="space-y-3">
              {visibleGroups.map((group) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  expanded={expandedId === group.id}
                  onToggle={() => setExpandedId(expandedId === group.id ? null : group.id)}
                  onDecision={handleDecision}
                  busy={loading}
                />
              ))}
            </div>
          )}
        </>
      )}

      {!activeRun && !loading && (
        <Card padded>
          <CardBody className="text-center py-8">
            <p className="text-sm text-muted">No reconciliation run yet. Upload and confirm both documents, then run reconciliation.</p>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
