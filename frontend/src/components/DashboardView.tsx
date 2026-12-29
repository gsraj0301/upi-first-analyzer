import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ApiError,
  getReconciliation,
  listReconciliations,
  privacySummary,
  type FeeFinding,
  type PrivacySummary,
  type RunDetail,
  type RunSummary,
  type SubscriptionFinding,
} from '../lib/api'
import {
  ChartIcon,
  CheckCircleIcon,
  ClockIcon,
  DashedCircleIcon,
  HelpIcon,
  ReceiptIcon,
  TagIcon,
} from './Icons'
import { TallyRing } from './TallyRing'
import { PageHeading } from './PageHeading'
import { Alert, Button, Skeleton, StatCard, StatusChip } from './ui'
import { formatDate, formatDateTime, formatInr, humanize } from '../lib/format'
import { isDemoLoaded } from '../lib/demo'

type DashboardViewProps = {
  csrf: string
  onNavigate?: (view: string) => void
}

const CHART_COLOURS = [
  '#0F4C46',
  '#14796E',
  '#1F7A4D',
  '#4F9588',
  '#7FAFA6',
  '#A8C8C1',
  '#C9DDD8',
  '#DCE9E5',
]

const CHART_DOT_CLASSES = [
  'bg-brand-deep',
  'bg-brand',
  'bg-matched',
  'bg-[#4F9588]',
  'bg-[#7FAFA6]',
  'bg-[#A8C8C1]',
  'bg-[#C9DDD8]',
  'bg-[#DCE9E5]',
]

function SpendingDonut({
  rows,
  total,
}: {
  rows: Array<{ label: string; paise: number }>
  total: number
}) {
  const radius = 50
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <svg
      viewBox="0 0 128 128"
      className="h-full w-full"
      role="img"
      aria-label="Doughnut chart of spending by category. Exact amounts are in the table beside it."
    >
      <title>Spending by category</title>
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        stroke="var(--hs-line)"
        strokeWidth="18"
      />
      {rows.map((row, index) => {
        const fraction = total > 0 ? row.paise / total : 0
        const length = circumference * fraction
        const segmentOffset = -offset
        offset += length
        return (
          <circle
            key={row.label}
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={CHART_COLOURS[index % CHART_COLOURS.length]}
            strokeWidth="18"
            strokeDasharray={`${length} ${Math.max(circumference - length, 0)}`}
            strokeDashoffset={segmentOffset}
            transform="rotate(-90 64 64)"
          />
        )
      })}
    </svg>
  )
}

function FeeFindingRow({ finding }: { finding: FeeFinding }) {
  return (
    <div className="rounded-card border border-fee/20 bg-fee-soft/45 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="fee" icon={<TagIcon className="h-3.5 w-3.5" />}>
            Bank charge
          </StatusChip>
          <h4 className="text-sm font-semibold text-ink">{humanize(finding.fee_type)}</h4>
        </div>
        <span className="text-base font-semibold text-ink tnum">
          {formatInr(finding.detected_amount_paise)}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{finding.explanation}</p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        {finding.expected_gst_paise !== null && finding.expected_gst_paise > 0 && (
          <span className="tnum">Expected GST {formatInr(finding.expected_gst_paise)}</span>
        )}
        <span>Rule {finding.rule_id || 'F'}</span>
      </div>
    </div>
  )
}

function SubscriptionRow({ finding }: { finding: SubscriptionFinding }) {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="fee" icon={<ClockIcon className="h-3.5 w-3.5" />}>
            Recurring
          </StatusChip>
          <h4 className="text-sm font-semibold text-ink">
            {humanize(finding.subscription_type)}
          </h4>
        </div>
        <div className="text-right">
          <p className="text-base font-semibold text-ink tnum">
            {formatInr(finding.monthly_paise)}
            <span className="text-xs font-normal text-ink-muted">/mo</span>
          </p>
          <p className="text-xs text-ink-muted tnum">{formatInr(finding.annual_paise)}/yr</p>
        </div>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{finding.explanation}</p>
      <p className="mt-2 text-xs text-ink-muted">
        {finding.occurrence_count} payment{finding.occurrence_count !== 1 ? 's' : ''} from{' '}
        {formatDate(finding.first_date)} to {formatDate(finding.last_date)} · about every{' '}
        {finding.avg_gap_days} day{finding.avg_gap_days !== 1 ? 's' : ''}
        {finding.rule_id ? ` · Rule ${finding.rule_id}` : ''}
      </p>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-10 w-72 max-w-full" />
      <div className="mt-8 grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex items-center justify-center rounded-card border border-line bg-white p-6">
          <Skeleton className="h-40 w-40 rounded-full" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="rounded-card border border-line bg-white p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-16" />
              <Skeleton className="mt-2 h-3 w-32" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-6 rounded-card border border-line bg-white p-5">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-4 h-48 w-full" />
      </div>
    </div>
  )
}

export default function DashboardView({ csrf, onNavigate }: DashboardViewProps) {
  const navigate = useNavigate()
  const go = onNavigate || navigate
  const [demoLoaded] = useState(() => isDemoLoaded())
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [run, setRun] = useState<RunDetail | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [privacyResponse, runResponse] = await Promise.all([
        privacySummary(csrf),
        listReconciliations(csrf),
      ])
      setPrivacy(privacyResponse)
      setRuns(runResponse.runs)
      if (runResponse.runs.length > 0) {
        const latest = runResponse.runs[0]
        const detail = await getReconciliation(latest.id, csrf)
        setRun(detail)
      } else {
        setRun(null)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not load your dashboard.')
    } finally {
      setLoading(false)
    }
  }, [csrf])

  useEffect(() => {
    void load()
  }, [load])

  const feeFindings = run?.fee_findings || []
  const categoryTotals = useMemo(() => run?.stats?.category_totals ?? {}, [run])

  const categoryRows = useMemo(
    () =>
      Object.entries(categoryTotals)
        .filter(([, value]) => (value.debit_paise || 0) > 0)
        .map(([label, value]) => ({ label, paise: value.debit_paise || 0 }))
        .sort((a, b) => b.paise - a.paise),
    [categoryTotals],
  )

  const totalSpend = useMemo(
    () => categoryRows.reduce((sum, row) => sum + row.paise, 0),
    [categoryRows],
  )

  if (loading) return <DashboardSkeleton />

  const stats = run?.stats
  const matched = Number(stats?.auto_groups ?? 0) + Number(stats?.accepted_groups ?? 0)
  const toConfirm = Number(stats?.suggested_groups ?? 0)
  const needsLook = Number(stats?.open_count ?? 0)
  const totalGroups = matched + toConfirm + needsLook
  const subscriptionFindings = run?.subscription_findings || []
  const subCount = subscriptionFindings.length
  const subMonthly = Number(
    stats?.subscription_monthly_paise ??
      subscriptionFindings.reduce((sum, finding) => sum + finding.monthly_paise, 0),
  )
  const subAnnual = Number(
    stats?.subscription_annual_paise ??
      subscriptionFindings.reduce((sum, finding) => sum + finding.annual_paise, 0),
  )
  const feeTotal = feeFindings.reduce((sum, finding) => sum + finding.detected_amount_paise, 0)

  const bankDoc = privacy?.documents.find((doc) => doc.id === run?.bank_document_id)
  const upiDoc = privacy?.documents.find((doc) => doc.id === run?.upi_document_id)

  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Dashboard"
        title="Your latest tally"
        description={
          run
            ? 'A calm summary of your latest reconciliation. Every result opens to its original statement line.'
            : 'Run your first reconciliation to see matched payments, differences and bank charges here.'
        }
      />

      {demoLoaded && (
        <Alert tone="info" title="This session includes synthetic sample data" className="mb-6">
          The demo bank statement and Google Pay report are made up to show how Hisaab works.
        </Alert>
      )}

      {error && (
        <Alert tone="danger" title="We couldn't load your dashboard" className="mb-6">
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            Try again
          </Button>
        </Alert>
      )}

      {!run ? (
        <div className="rounded-card border border-dashed border-line bg-ruled-paper px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
            <ChartIcon className="h-6 w-6" />
          </span>
          <h2 className="mt-4 font-display text-2xl font-semibold text-ink">
            Nothing to show yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
            Import your bank and UPI statements to start tallying. Upload both, check the rows we
            read, then run the match.
          </p>
          <Button className="mt-5" onClick={() => go('/upload')}>
            Import statements
          </Button>
        </div>
      ) : (
        <>
          <section className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <div className="flex flex-col items-center justify-center rounded-card border border-line bg-white p-6 text-center">
              <TallyRing tallied={matched} total={totalGroups} />
              <p className="mt-4 max-w-[16rem] text-sm leading-relaxed text-ink-muted">
                {totalGroups === 0
                  ? 'No payments to tally in this run yet.'
                  : toConfirm > 0
                    ? 'Some matches still need your confirmation before they count.'
                    : needsLook > 0
                      ? 'Some items still need a look. Each one has a plain reason.'
                      : 'Every payment in this run is accounted for.'}
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                Run {formatDateTime(run.created_at)}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <StatCard
                icon={<CheckCircleIcon className="h-5 w-5" />}
                label="Matched"
                value={matched}
                subtitle="with evidence from both statements"
                tone="matched"
              />
              <StatCard
                icon={<HelpIcon className="h-5 w-5" />}
                label="Please confirm"
                value={toConfirm}
                subtitle="waiting for your yes or no"
                tone="review"
              />
              <StatCard
                icon={<DashedCircleIcon className="h-5 w-5" />}
                label="Needs a look"
                value={needsLook}
                subtitle="each with a plain-language reason"
                tone="review"
              />
              <StatCard
                icon={<ReceiptIcon className="h-5 w-5" />}
                label="Bank charges"
                value={feeFindings.length}
                subtitle={
                  feeFindings.length > 0
                    ? `${formatInr(feeTotal)} found — charges, not errors`
                    : 'no charges found in this run'
                }
                tone="fee"
              />
            </div>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <section className="rounded-card border border-line bg-white p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-ink">Spending by category</h2>
              {categoryRows.length === 0 ? (
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  No spending by category yet. Categories appear after you confirm both statements
                  and run a reconciliation.
                </p>
              ) : (
                <div className="mt-4 grid items-center gap-6 sm:grid-cols-[minmax(0,210px)_minmax(0,1fr)]">
                  <figure className="relative mx-auto aspect-square w-full max-w-[210px]">
                    <SpendingDonut rows={categoryRows} total={totalSpend} />
                    <figcaption className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                      <span className="text-xs text-ink-muted">Total spend</span>
                      <span className="mt-0.5 text-lg font-semibold text-ink tnum">
                        {formatInr(totalSpend)}
                      </span>
                    </figcaption>
                  </figure>

                  <div>
                    <table className="w-full text-sm">
                      <caption className="sr-only">
                        Spending by category, with amounts in rupees
                      </caption>
                      <thead>
                        <tr className="border-b border-line text-left text-xs text-ink-muted">
                          <th scope="col" className="pb-2 font-medium">
                            Category
                          </th>
                          <th scope="col" className="pb-2 text-right font-medium">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {categoryRows.map((row, index) => (
                          <tr key={row.label} className="border-b border-line/70 last:border-0">
                            <td className="py-2 pr-3">
                              <span className="flex items-center gap-2">
                                <span
                                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                    CHART_DOT_CLASSES[index % CHART_DOT_CLASSES.length]
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="text-ink">{humanize(row.label)}</span>
                              </span>
                            </td>
                            <td className="py-2 text-right font-semibold text-ink tnum">
                              {formatInr(row.paise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-card border border-line bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                  <ReceiptIcon className="h-5 w-5 text-fee-ink" />
                  Charges you may have missed
                </h2>
                <StatusChip tone="fee">
                  {feeFindings.length} finding{feeFindings.length !== 1 ? 's' : ''}
                </StatusChip>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                Bank charges are information, not errors. Each one shows the fee and any GST we can
                work out.
              </p>
              {feeFindings.length === 0 ? (
                <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                  No bank charges were detected in this run. If your statement has fees, they will
                  appear here with the rule and GST worked out.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {feeFindings.map((finding) => (
                    <FeeFindingRow key={finding.id} finding={finding} />
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="mt-6 rounded-card border border-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                <ClockIcon className="h-5 w-5 text-fee-ink" />
                Recurring payments
              </h2>
              <StatusChip tone="fee">
                {subCount} found{subCount === 1 ? '' : 's'}
              </StatusChip>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Payments that repeat on a regular cadence, like streaming, music or cloud storage.
            </p>
            {subCount === 0 ? (
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                No recurring payments were detected in this run.
              </p>
            ) : (
              <>
                <dl className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
                  <div className="rounded-control border border-line bg-paper px-3 py-2.5">
                    <dt className="text-xs text-ink-muted">Estimated monthly</dt>
                    <dd className="mt-1 text-xl font-semibold text-ink tnum">
                      {formatInr(subMonthly)}
                    </dd>
                  </div>
                  <div className="rounded-control border border-line bg-paper px-3 py-2.5">
                    <dt className="text-xs text-ink-muted">Estimated yearly</dt>
                    <dd className="mt-1 text-xl font-semibold text-ink tnum">
                      {formatInr(subAnnual)}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {(run.subscription_findings || []).map((finding) => (
                    <SubscriptionRow key={finding.id} finding={finding} />
                  ))}
                </div>
              </>
            )}
          </section>

          <details className="mt-6 rounded-card border border-line bg-white">
            <summary className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-card px-5 py-4 text-sm font-semibold text-ink">
              Run details
              <span className="text-xs font-normal text-ink-muted">
                ruleset {run.ruleset_version}
              </span>
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-4">
              <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Date window</dt>
                  <dd className="text-ink tnum">{run.window_days} day(s)</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Refund window</dt>
                  <dd className="text-ink tnum">{run.refund_window_days} day(s)</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Ruleset version</dt>
                  <dd className="font-mono text-xs text-ink">{run.ruleset_version}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Created</dt>
                  <dd className="text-ink">{formatDateTime(run.created_at)}</dd>
                </div>
                {bankDoc && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Bank statement</dt>
                    <dd className="text-right text-ink">
                      {formatDate(bankDoc.period_start)} – {formatDate(bankDoc.period_end)} ·
                      ••••{bankDoc.account_masked || '—'}
                    </dd>
                  </div>
                )}
                {upiDoc && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">UPI report</dt>
                    <dd className="text-right text-ink">
                      {formatDate(upiDoc.period_start)} – {formatDate(upiDoc.period_end)}
                    </dd>
                  </div>
                )}
                {privacy && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Session</dt>
                    <dd className="text-right text-ink">
                      {privacy.mode === 'account' ? 'Account session' : 'Private session'}
                      {privacy.session_expires_at
                        ? ` · ends ${formatDateTime(privacy.session_expires_at)}`
                        : ''}
                    </dd>
                  </div>
                )}
                {runs.length > 1 && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-muted">Earlier runs</dt>
                    <dd className="text-ink tnum">{runs.length - 1}</dd>
                  </div>
                )}
              </dl>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
