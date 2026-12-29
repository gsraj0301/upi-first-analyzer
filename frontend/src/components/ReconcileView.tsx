import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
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
  type GroupMember,
  type MatchGroup,
  type RunDetail,
  type RunSummary,
  type SubscriptionFinding,
} from '../lib/api'
import {
  fieldLabel,
  formatDate,
  formatDateTime,
  formatDirectionAmount,
  formatInr,
  humanize,
  reasonDescription,
  reasonLabel,
} from '../lib/format'
import {
  channelLabel,
  groupStatusLabel,
  groupStatusTone,
  groupTypeLabel,
  providerLabel,
} from '../lib/status'
import { isDemoLoaded } from '../lib/demo'
import {
  BankIcon,
  CheckCircleIcon,
  ClockIcon,
  DashedCircleIcon,
  HelpIcon,
  PhoneIcon,
  RupeeIcon,
  TagIcon,
} from './Icons'
import { EvidenceDrawer } from './EvidenceDrawer'
import { PageHeading } from './PageHeading'
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Skeleton,
  StatusChip,
} from './ui'

type TabKey = 'matched' | 'suggested' | 'open' | 'fees' | 'subscriptions'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'matched', label: 'Matched' },
  { key: 'suggested', label: 'Please confirm' },
  { key: 'open', label: 'Needs a look' },
  { key: 'fees', label: 'Bank charges' },
  { key: 'subscriptions', label: 'Subscriptions' },
]

const REASON_ORDER = ['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07', 'O08', 'O09', 'O10', 'O99']

function preferredTab(groups: MatchGroup[]): TabKey {
  if (groups.some((group) => group.status === 'suggested')) return 'suggested'
  if (groups.some((group) => group.type === 'open')) return 'open'
  return 'matched'
}

function plainGroupSummary(group: MatchGroup): string {
  if (group.status === 'rejected') {
    return 'You marked this payment as not a match. It is listed under Needs a look instead.'
  }
  if (group.type === 'open') return reasonDescription(group.reason_code)
  if (group.status === 'suggested') {
    return group.type === 'likely'
      ? 'The amount and nearby date match, but the statements do not share a reference. We did not guess — please confirm.'
      : 'This payment looks like a match, but we want your confirmation before counting it.'
  }
  switch (group.type) {
    case 'exact':
      return 'The reference and amount match on both statements.'
    case 'fee_adjusted':
      return 'The UPI payment and the bank credit match once the bank charge and GST are taken into account.'
    case 'refund':
      return 'The bank and UPI credits match as a refund or reversal.'
    case 'batch':
      return 'One bank credit matches several UPI payments once charges are accounted for.'
    case 'likely':
      return 'The amount and nearby date match. Please confirm this one.'
    default:
      return group.explanation
  }
}

function groupAmount(group: MatchGroup): string | null {
  const calc = group.calc
  if (typeof calc.app_amount_paise === 'number') {
    return formatDirectionAmount(calc.app_amount_paise, 'debit')
  }
  if (typeof calc.amount_paise === 'number') {
    const direction =
      group.members.find((member) => member.txn)?.txn?.direction === 'credit' ? 'credit' : 'debit'
    return formatDirectionAmount(calc.amount_paise, direction)
  }
  if (typeof calc.bank_amount_paise === 'number') {
    return formatDirectionAmount(calc.bank_amount_paise, 'debit')
  }
  const txn = group.members.find((member) => member.txn)?.txn
  return txn ? formatDirectionAmount(txn.amount_paise, txn.direction) : null
}

function calcLabel(key: string): string {
  return fieldLabel(key.replace(/_paise$/, ''))
}

function calcValue(key: string, value: unknown): string {
  if (typeof value === 'number' && key.endsWith('_paise')) return formatInr(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object' && value !== null) return JSON.stringify(value)
  return String(value)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlightTerms(group: MatchGroup): string[] {
  const terms = new Set<string>()
  for (const member of group.members) {
    const txn = member.txn
    if (!txn) continue
    if (txn.counterparty && txn.counterparty.trim().length >= 3) terms.add(txn.counterparty.trim())
    if (txn.ref_id && txn.ref_id.trim().length >= 4) terms.add(txn.ref_id.trim())
    const amount = formatInr(txn.amount_paise).replace('₹', '')
    if (amount.length >= 3) terms.add(amount)
  }
  const reference = group.calc.reference
  if (typeof reference === 'string' && reference.trim().length >= 4) {
    terms.add(reference.trim())
  }
  return Array.from(terms).sort((a, b) => b.length - a.length)
}

function HighlightedQuote({ quote, terms }: { quote: string; terms: string[] }) {
  if (terms.length === 0) return <>{quote}</>
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi')
  const parts = quote.split(pattern)
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded-[3px] bg-review-soft px-0.5 text-ink">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  )
}

function MemberLine({ member }: { member: GroupMember }) {
  const txn = member.txn
  const sideLabel = member.side === 'bank' ? 'Bank statement' : 'UPI report'
  return (
    <div className="min-w-0 rounded-card border border-line bg-paper p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
          {member.side === 'bank' ? (
            <BankIcon className="h-3.5 w-3.5" />
          ) : (
            <PhoneIcon className="h-3.5 w-3.5" />
          )}
          {sideLabel}
        </span>
        {txn && (
          <span
            className={`text-sm font-semibold tnum ${
              txn.direction === 'credit' ? 'text-matched' : 'text-ink'
            }`}
          >
            {formatDirectionAmount(txn.amount_paise, txn.direction)}
          </span>
        )}
      </div>
      {txn ? (
        <>
          <p className="mt-2 break-words text-sm font-medium text-ink">{txn.narration_raw}</p>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-ink-muted sm:grid-cols-2">
            <div>
              <dt className="sr-only">Date</dt>
              <dd>{formatDate(txn.txn_date)}</dd>
            </div>
            <div>
              <dt className="sr-only">Channel</dt>
              <dd>{channelLabel(txn.channel)}</dd>
            </div>
            {txn.counterparty && (
              <div className="sm:col-span-2">
                <dt className="inline">Paid to / received from: </dt>
                <dd className="inline break-words text-ink">{txn.counterparty}</dd>
              </div>
            )}
            {txn.vpa && (
              <div className="break-all sm:col-span-2">
                <dt className="inline">UPI ID: </dt>
                <dd className="inline">{txn.vpa}</dd>
              </div>
            )}
            {txn.ref_id && (
              <div className="break-all sm:col-span-2">
                <dt className="inline">Reference: </dt>
                <dd className="inline">{txn.ref_id}</dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Source line unavailable.</p>
      )}
    </div>
  )
}

function GroupMembers({ group }: { group: MatchGroup }) {
  const bankMembers = group.members.filter((member) => member.side === 'bank')
  const upiMembers = group.members.filter((member) => member.side === 'upi')
  const hasBothSides = bankMembers.length > 0 && upiMembers.length > 0
  if (!hasBothSides) {
    return (
      <div className="mt-4 grid gap-3">
        {group.members.map((member) => (
          <MemberLine key={`${member.transaction_id}-${member.side}`} member={member} />
        ))}
      </div>
    )
  }
  const tone = groupStatusTone(group)
  const matched = tone === 'matched'
  return (
    <div className="relative mt-4 grid gap-3 sm:grid-cols-2 sm:gap-10">
      <span
        className="pointer-events-none absolute bottom-3 left-1/2 top-3 hidden -translate-x-1/2 sm:block"
        aria-hidden="true"
      >
        <span
          className={`connector-draw block h-full border-l-2 ${
            matched ? 'border-matched' : 'border-dashed border-review'
          }`}
        />
      </span>
      <span
        className={`pointer-events-none absolute left-1/2 top-1/2 z-10 hidden h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-white sm:flex ${
          matched ? 'border-matched text-matched' : 'border-review text-review-ink'
        }`}
        aria-hidden="true"
      >
        {matched ? (
          <CheckCircleIcon className="h-4 w-4" />
        ) : (
          <HelpIcon className="h-4 w-4" />
        )}
      </span>
      <div className="space-y-3">
        {bankMembers.map((member) => (
          <MemberLine key={`${member.transaction_id}-${member.side}`} member={member} />
        ))}
      </div>
      <div className="space-y-3">
        {upiMembers.map((member) => (
          <MemberLine key={`${member.transaction_id}-${member.side}`} member={member} />
        ))}
      </div>
    </div>
  )
}

function GroupCard({
  group,
  onEvidence,
  onDecision,
  busy,
}: {
  group: MatchGroup
  onEvidence: (group: MatchGroup) => void
  onDecision: (group: MatchGroup, decision: 'accept' | 'reject') => void
  busy: boolean
}) {
  const amount = groupAmount(group)
  const title = group.type === 'open' ? reasonLabel(group.reason_code) : groupTypeLabel(group.type)
  const tone = groupStatusTone(group)
  const statusLabel = groupStatusLabel(group)
  const statusIcon =
    tone === 'matched' ? (
      <CheckCircleIcon className="h-3.5 w-3.5" />
    ) : group.type === 'open' || group.status === 'rejected' ? (
      <DashedCircleIcon className="h-3.5 w-3.5" />
    ) : (
      <HelpIcon className="h-3.5 w-3.5" />
    )
  return (
    <article
      className="rounded-card border border-line bg-white p-5"
      data-testid={`group-${group.type}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={tone} icon={statusIcon}>
              {statusLabel}
            </StatusChip>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
              {title}
            </h3>
            {group.type === 'fee_adjusted' && tone === 'matched' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-fee-ink">
                <RupeeIcon className="h-3.5 w-3.5" />
                after charges
              </span>
            )}
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink">{plainGroupSummary(group)}</p>
        </div>
        {amount && (
          <p className="shrink-0 text-lg font-semibold text-ink tnum sm:text-xl">{amount}</p>
        )}
      </div>

      {group.members.length > 0 && <GroupMembers group={group} />}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onEvidence(group)}>
          View evidence
        </Button>
        {group.status === 'suggested' && (
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onDecision(group, 'accept')}
            >
              Accept match
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onDecision(group, 'reject')}
            >
              Not a match
            </Button>
          </>
        )}
      </div>
    </article>
  )
}

function FeeCard({ finding }: { finding: FeeFinding }) {
  return (
    <article className="rounded-card border border-fee/20 bg-white p-5" data-testid="fee-finding">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone="fee" icon={<TagIcon className="h-3.5 w-3.5" />}>
              Bank charge
            </StatusChip>
            <h3 className="text-base font-semibold text-ink">{humanize(finding.fee_type)}</h3>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {finding.explanation}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            Rule {finding.rule_id || 'F'} ·{' '}
            {finding.status === 'confirmed'
              ? 'charge found in the statement'
              : 'expected GST may not appear as a separate line'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold text-ink tnum">
            {formatInr(finding.detected_amount_paise)}
          </p>
          {finding.expected_gst_paise !== null && finding.expected_gst_paise > 0 && (
            <p className="mt-1 text-xs text-ink-muted tnum">
              Expected GST {formatInr(finding.expected_gst_paise)}
            </p>
          )}
        </div>
      </div>
    </article>
  )
}

function SubscriptionCard({ finding }: { finding: SubscriptionFinding }) {
  return (
    <article
      className="rounded-card border border-line bg-white p-5"
      data-testid="subscription-finding"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone="fee" icon={<ClockIcon className="h-3.5 w-3.5" />}>
              Recurring
            </StatusChip>
            <h3 className="text-base font-semibold text-ink">
              {humanize(finding.subscription_type)}
            </h3>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {finding.explanation}
          </p>
          <p className="mt-1.5 text-xs text-ink-muted">
            {finding.occurrence_count} payment{finding.occurrence_count !== 1 ? 's' : ''} from{' '}
            {formatDate(finding.first_date)} to {formatDate(finding.last_date)} · about every{' '}
            {finding.avg_gap_days} day{finding.avg_gap_days !== 1 ? 's' : ''}
            {finding.rule_id ? ` · Rule ${finding.rule_id}` : ''}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold text-ink tnum">
            {formatInr(finding.monthly_paise)}
            <span className="text-sm font-normal text-ink-muted">/mo</span>
          </p>
          <p className="mt-1 text-xs text-ink-muted tnum">
            {formatInr(finding.annual_paise)}/yr estimated
          </p>
        </div>
      </div>
    </article>
  )
}

function ReconcileSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="rounded-card border border-line bg-white p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-4 h-8 w-16" />
            <Skeleton className="mt-2 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="rounded-card border border-line bg-white p-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-4 w-3/4" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  )
}

export default function ReconcileView({ csrf }: { csrf: string }) {
  const location = useLocation()
  const [sampleLoaded] = useState(
    () => Boolean((location.state as { sample?: boolean } | null)?.sample) || isDemoLoaded(),
  )
  const [reloadKey, setReloadKey] = useState(0)
  const [documents, setDocuments] = useState<DocumentSummary[]>([])
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [activeRun, setActiveRun] = useState<RunDetail | null>(null)
  const [groups, setGroups] = useState<MatchGroup[]>([])
  const [selectedBank, setSelectedBank] = useState('')
  const [selectedUpi, setSelectedUpi] = useState('')
  const [windowDays, setWindowDays] = useState('2')
  const [tab, setTab] = useState<TabKey>('matched')
  const [reasonFilter, setReasonFilter] = useState('')
  const [evidenceGroup, setEvidenceGroup] = useState<MatchGroup | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRun = useCallback(
    async (runId: string) => {
      setBusy(true)
      setError(null)
      try {
        const [detail, groupResponse] = await Promise.all([
          getReconciliation(runId, csrf),
          listGroups(runId, {}, csrf),
        ])
        setActiveRun(detail)
        setGroups(groupResponse.groups)
        setTab(preferredTab(groupResponse.groups))
        setReasonFilter('')
        setEvidenceGroup(null)
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : 'We could not load that reconciliation run.',
        )
      } finally {
        setBusy(false)
      }
    },
    [csrf],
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
          setTab(preferredTab(groupResponse.groups))
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : 'We could not load your matches. Try again.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [csrf, reloadKey])

  const bankDocs = useMemo(
    () =>
      documents.filter((doc) => doc.kind === 'bank_statement' && doc.status === 'confirmed'),
    [documents],
  )
  const upiDocs = useMemo(
    () => documents.filter((doc) => doc.kind === 'upi_report' && doc.status === 'confirmed'),
    [documents],
  )
  const effectiveBank = selectedBank || bankDocs[0]?.id || ''
  const effectiveUpi = selectedUpi || upiDocs[0]?.id || ''

  const matchedGroups = useMemo(
    () =>
      groups.filter(
        (group) =>
          group.type !== 'open' && (group.status === 'auto' || group.status === 'accepted'),
      ),
    [groups],
  )
  const suggestedGroups = useMemo(
    () => groups.filter((group) => group.status === 'suggested'),
    [groups],
  )
  const openGroups = useMemo(() => groups.filter((group) => group.type === 'open'), [groups])
  const openReasons = useMemo(
    () =>
      Array.from(new Set(openGroups.map((group) => group.reason_code || 'O99'))).sort(
        (a, b) => REASON_ORDER.indexOf(a) - REASON_ORDER.indexOf(b),
      ),
    [openGroups],
  )
  const visibleGroups = useMemo(() => {
    if (tab === 'matched') return matchedGroups
    if (tab === 'suggested') return suggestedGroups
    if (tab === 'open') {
      return reasonFilter
        ? openGroups.filter((group) => (group.reason_code || 'O99') === reasonFilter)
        : openGroups
    }
    return []
  }, [tab, matchedGroups, suggestedGroups, openGroups, reasonFilter])

  const handleCreate = useCallback(async () => {
    if (!effectiveBank || !effectiveUpi) {
      setError('Upload and confirm one bank statement and one UPI report first.')
      return
    }
    const parsedWindow = Number(windowDays)
    if (!Number.isInteger(parsedWindow) || parsedWindow < 0 || parsedWindow > 7) {
      setError('The match window must be a whole number from 0 to 7 days.')
      return
    }
    setBusy(true)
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
      setReasonFilter('')
      setEvidenceGroup(null)
      setTab(preferredTab(groupResponse.groups))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not run the reconciliation.')
    } finally {
      setBusy(false)
    }
  }, [csrf, effectiveBank, effectiveUpi, windowDays])

  const handleDecision = useCallback(
    async (group: MatchGroup, decision: 'accept' | 'reject') => {
      if (!activeRun) return
      setBusy(true)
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
        setEvidenceGroup(null)
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'We could not save that decision.')
      } finally {
        setBusy(false)
      }
    },
    [csrf, activeRun],
  )

  const stats = activeRun?.stats
  const warnings = Array.isArray(stats?.warnings) ? (stats?.warnings as string[]) : []
  const matchedCount =
    Number(stats?.auto_groups ?? 0) + Number(stats?.accepted_groups ?? 0)
  const suggestedCount = Number(stats?.suggested_groups ?? 0)
  const openCount = Number(stats?.open_count ?? 0)
  const feeCount = activeRun?.fee_findings.length ?? 0
  const subscriptionCount = activeRun?.subscription_findings.length ?? 0
  const tabCounts: Record<TabKey, number> = {
    matched: matchedGroups.length,
    suggested: suggestedGroups.length,
    open: openGroups.length,
    fees: feeCount,
    subscriptions: subscriptionCount,
  }
  const evidenceTerms = evidenceGroup ? highlightTerms(evidenceGroup) : []
  const documentsReady = bankDocs.length > 0 && upiDocs.length > 0

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Matches"
        title="What matched, and what didn't"
        description="Every result shows the original line and the rule behind it. Nothing is forced — you confirm the ones that are not certain."
      />

      {sampleLoaded && (
        <Alert tone="info" title="This session includes synthetic sample data" className="mb-6">
          The demo HDFC statement and Google Pay report are made up to show how Hisaab works. They
          contain no real payments or account details.
        </Alert>
      )}

      {error && (
        <Alert tone="danger" title="Something went wrong" className="mb-6">
          <p>{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            Try again
          </Button>
        </Alert>
      )}

      {loading ? (
        <ReconcileSkeleton />
      ) : (
        <>
          <Card className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">Run a reconciliation</h2>
              {runs.length > 0 && (
                <Select
                  id="run-history"
                  label="Run history"
                  size="sm"
                  value={activeRun?.id || ''}
                  onChange={(event) => {
                    if (event.target.value) void loadRun(event.target.value)
                  }}
                  disabled={busy}
                  className="sm:w-72"
                >
                  {runs.map((run) => (
                    <option key={run.id} value={run.id}>
                      {formatDateTime(run.created_at)} · {run.stats.group_count ?? 0} results
                    </option>
                  ))}
                </Select>
              )}
            </div>

            {documentsReady ? (
              <>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Select
                    id="reconcile-bank"
                    label="Bank statement"
                    value={effectiveBank}
                    onChange={(event) => setSelectedBank(event.target.value)}
                    disabled={busy}
                  >
                    {bankDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {providerLabel(doc.provider)} · {formatDate(doc.period_start)} to{' '}
                        {formatDate(doc.period_end)} · ••••{doc.account_masked || '—'}
                      </option>
                    ))}
                  </Select>
                  <Select
                    id="reconcile-upi"
                    label="UPI report"
                    value={effectiveUpi}
                    onChange={(event) => setSelectedUpi(event.target.value)}
                    disabled={busy}
                  >
                    {upiDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {providerLabel(doc.provider)} · {formatDate(doc.period_start)} to{' '}
                        {formatDate(doc.period_end)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,220px)_auto] sm:items-end">
                  <Input
                    id="reconcile-window"
                    label="Allow dates up to this many days apart"
                    type="number"
                    min={0}
                    max={7}
                    hint="0 to 7 days"
                    value={windowDays}
                    onChange={(event) => setWindowDays(event.target.value)}
                    disabled={busy}
                  />
                  <Button loading={busy} onClick={() => void handleCreate()} className="w-full sm:w-auto">
                    {busy ? 'Running…' : activeRun ? 'Run again' : 'Run reconciliation'}
                  </Button>
                </div>
              </>
            ) : (
              <div className="mt-4 rounded-card border border-dashed border-line bg-ruled-paper p-6 text-center">
                <p className="text-base font-medium text-ink">
                  Import your bank and UPI statements to start tallying.
                </p>
                <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-muted">
                  You need one confirmed HDFC bank statement and one confirmed Google Pay report
                  before matching can start.
                </p>
                <Link
                  to="/upload"
                  className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-control bg-brand px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-deep"
                >
                  Upload statements
                </Link>
              </div>
            )}
          </Card>

          {!activeRun && documentsReady && !busy && (
            <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
              <p className="font-display text-xl font-semibold text-ink">No results yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
                Choose your two confirmed statements above and run the reconciliation.
              </p>
            </div>
          )}

          {activeRun && (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-card border border-line bg-white p-4">
                  <p className="text-sm text-ink-muted">Matched</p>
                  <p className="mt-2 text-3xl font-semibold leading-none text-ink tnum">
                    {matchedCount}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">with evidence on both sides</p>
                </div>
                <div className="rounded-card border border-line bg-white p-4">
                  <p className="text-sm text-ink-muted">Please confirm</p>
                  <p className="mt-2 text-3xl font-semibold leading-none text-ink tnum">
                    {suggestedCount}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">waiting for your yes or no</p>
                </div>
                <div className="rounded-card border border-line bg-white p-4">
                  <p className="text-sm text-ink-muted">Needs a look</p>
                  <p className="mt-2 text-3xl font-semibold leading-none text-ink tnum">
                    {openCount}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">explained in plain words</p>
                </div>
                <div className="rounded-card border border-line bg-white p-4">
                  <p className="text-sm text-ink-muted">Bank charges</p>
                  <p className="mt-2 text-3xl font-semibold leading-none text-ink tnum">
                    {feeCount}
                  </p>
                  <p className="mt-2 text-xs text-ink-muted">not errors — just fees</p>
                </div>
              </div>

              {warnings.length > 0 && (
                <div className="mb-5 space-y-2">
                  {warnings.map((warning) => (
                    <Alert key={warning} tone="warning" title="A note about these statements">
                      {warning}
                    </Alert>
                  ))}
                </div>
              )}

              <div className="mb-5">
                <div
                  className="inline-flex max-w-full flex-wrap gap-1 rounded-card border border-line bg-white p-1"
                  role="tablist"
                  aria-label="Reconciliation results"
                >
                  {TABS.map((item) => {
                    const selected = tab === item.key
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => {
                          setTab(item.key);
                          if (item.key !== 'open') setReasonFilter('')
                        }}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-3 text-sm font-semibold transition-colors duration-150 ${
                          selected
                            ? 'bg-brand text-white'
                            : 'text-ink-muted hover:bg-brand-soft hover:text-brand-deep'
                        }`}
                      >
                        {item.label}
                        <span className={`text-xs tabular-nums ${selected ? 'text-white/85' : 'text-ink-muted'}`}>
                          {tabCounts[item.key]}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <details className="mb-5 rounded-card border border-line bg-white">
                <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-card px-4 py-3 text-sm font-semibold text-ink">
                  Run details
                  <span className="text-xs font-normal text-ink-muted">
                    {formatDateTime(activeRun.created_at)} · ruleset {activeRun.ruleset_version}
                  </span>
                </summary>
                <dl className="grid gap-x-8 gap-y-2 border-t border-line px-4 py-3 text-sm sm:grid-cols-2">
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Date window</dt>
                    <dd className="text-ink tnum">{activeRun.window_days} day(s)</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Refund window</dt>
                    <dd className="text-ink tnum">{activeRun.refund_window_days} day(s)</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Accepted by you</dt>
                    <dd className="text-ink tnum">{Number(stats?.accepted_groups ?? 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Rejected by you</dt>
                    <dd className="text-ink tnum">{Number(stats?.rejected_groups ?? 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 sm:col-span-2">
                    <dt className="text-ink-muted">Ruleset</dt>
                    <dd className="font-mono text-xs text-ink">{activeRun.ruleset_version}</dd>
                  </div>
                </dl>
              </details>

              {tab === 'open' && openReasons.length > 0 && (
                <div className="mb-4" aria-label="Filter by reason">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                    Filter by reason
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setReasonFilter('')}
                      aria-pressed={reasonFilter === ''}
                      className={`min-h-[44px] rounded-full border px-3.5 text-sm font-semibold transition-colors duration-150 ${
                        reasonFilter === ''
                          ? 'border-brand bg-brand-soft text-brand-deep'
                          : 'border-line bg-white text-ink-muted hover:border-brand/40 hover:text-brand-deep'
                      }`}
                    >
                      All ({openGroups.length})
                    </button>
                    {openReasons.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setReasonFilter(reason)}
                        aria-pressed={reasonFilter === reason}
                        className={`min-h-[44px] rounded-full border px-3.5 text-sm font-semibold transition-colors duration-150 ${
                          reasonFilter === reason
                            ? 'border-brand bg-brand-soft text-brand-deep'
                            : 'border-line bg-white text-ink-muted hover:border-brand/40 hover:text-brand-deep'
                        }`}
                      >
                        {reasonLabel(reason)} (
                        {openGroups.filter((group) => (group.reason_code || 'O99') === reason).length})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'fees' ? (
                feeCount === 0 ? (
                  <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
                    <p className="text-sm text-ink-muted">
                      No bank charges were found in this run.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeRun.fee_findings.map((finding) => (
                      <FeeCard key={finding.id} finding={finding} />
                    ))}
                  </div>
                )
              ) : tab === 'subscriptions' ? (
                subscriptionCount === 0 ? (
                  <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
                    <p className="text-sm text-ink-muted">
                      No recurring payments were found in this run.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeRun.subscription_findings.map((finding) => (
                      <SubscriptionCard key={finding.id} finding={finding} />
                    ))}
                  </div>
                )
              ) : visibleGroups.length === 0 ? (
                <div className="rounded-card border border-dashed border-line bg-ruled-paper p-8 text-center">
                  <p className="text-sm text-ink-muted">
                    {tab === 'matched'
                      ? 'Nothing has been matched in this view yet.'
                      : tab === 'suggested'
                        ? 'No matches are waiting for your confirmation.'
                        : 'No items need a look in this view.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleGroups.map((group) => (
                    <GroupCard
                      key={group.id}
                      group={group}
                      onEvidence={setEvidenceGroup}
                      onDecision={(target, decision) => void handleDecision(target, decision)}
                      busy={busy}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      <EvidenceDrawer
        open={evidenceGroup !== null}
        onClose={() => setEvidenceGroup(null)}
        title={evidenceGroup ? plainGroupSummary(evidenceGroup) : 'Evidence'}
      >
        {evidenceGroup && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip
                tone={groupStatusTone(evidenceGroup)}
                icon={
                  groupStatusTone(evidenceGroup) === 'matched' ? (
                    <CheckCircleIcon className="h-3.5 w-3.5" />
                  ) : (
                    <DashedCircleIcon className="h-3.5 w-3.5" />
                  )
                }
              >
                {groupStatusLabel(evidenceGroup)}
              </StatusChip>
              <span className="text-xs text-ink-muted">
                Rule {evidenceGroup.rule_id || '—'}
                {evidenceGroup.rule_version ? ` · ruleset ${evidenceGroup.rule_version}` : ''}
              </span>
              {evidenceGroup.decided_at && (
                <span className="text-xs text-ink-muted">
                  · decided {formatDate(evidenceGroup.decided_at)}
                </span>
              )}
            </div>

            {groupAmount(evidenceGroup) && (
              <p className="text-3xl font-semibold text-ink tnum">
                {groupAmount(evidenceGroup)}
              </p>
            )}

            <div className="space-y-3">
              {evidenceGroup.evidence.map((item) => (
                <figure key={item.id} className="rounded-card border border-line bg-paper p-4">
                  <figcaption className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                    {item.side === 'bank' ? 'Bank statement line' : 'UPI report line'}
                  </figcaption>
                  <blockquote className="mt-2 break-words font-mono text-sm leading-relaxed text-ink">
                    “<HighlightedQuote quote={item.quote} terms={evidenceTerms} />”
                  </blockquote>
                  {item.rule_explanation && (
                    <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                      {item.rule_explanation}
                    </p>
                  )}
                  {Object.keys(item.calculation).length > 0 && (
                    <dl className="mt-3 grid gap-x-4 gap-y-1 border-t border-line pt-3 text-xs sm:grid-cols-2">
                      {Object.entries(item.calculation).map(([key, value]) => (
                        <div key={key} className="flex justify-between gap-3">
                          <dt className="text-ink-muted">{calcLabel(key)}</dt>
                          <dd className="text-right font-medium text-ink tnum">
                            {calcValue(key, value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </figure>
              ))}
              {evidenceGroup.evidence.length === 0 && (
                <p className="text-sm text-ink-muted">
                  No original line is attachable for this result.
                </p>
              )}
            </div>

            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                How this was decided
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink">
                {plainGroupSummary(evidenceGroup)}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                {evidenceGroup.explanation}
              </p>
            </div>

            {evidenceGroup.status === 'suggested' && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="secondary"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void handleDecision(evidenceGroup, 'accept')}
                >
                  Accept match
                </Button>
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void handleDecision(evidenceGroup, 'reject')}
                >
                  Not a match
                </Button>
              </div>
            )}
          </div>
        )}
      </EvidenceDrawer>
    </div>
  )
}
