import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  getReconciliation,
  listReconciliations,
  privacySummary,
  type FeeFinding,
  type PrivacySummary,
  type RunDetail,
  type RunSummary,
} from '../lib/api'
import { Doughnut } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, Tooltip, Legend, ArcElement } from 'chart.js'
import { CheckCircleIcon, EyeIcon, HelpIcon, ReceiptIcon, UploadIcon } from './Icons'
import { Card, CardHeader, CardTitle, CardBody, Button, StatCard } from './ui'
import { formatInr, formatDate } from '../lib/format'

ChartJS.register(CategoryScale, Tooltip, Legend, ArcElement)

type DashboardViewProps = {
  csrf: string
  onNavigate?: (view: string) => void
}

function formatPaise(paise: number) {
  return formatInr(paise)
}

const CHART_COLOURS = [
  '#0F766E', // teal
  '#3B5B8C', // slate-blue
  '#C58A1B', // ochre
  '#B5533C', // clay
  '#7FA38A', // sage
  '#94A3B8', // grey
]

function FeeFindingRow({ finding }: { finding: FeeFinding }) {
  return (
    <div className="rounded-control border border-hisaab-border bg-hisaab-fee-bg/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-hisaab-fee-bg px-2 py-0.5 font-mono text-xs text-hisaab-fee">
            {finding.rule_id || 'F'}
          </span>
          <h4 className="text-sm font-bold capitalize text-hisaab-ink">
            {finding.fee_type.replace(/_/g, ' ')}
          </h4>
        </div>
        <span className="text-sm font-semibold tabular-nums text-hisaab-ink">
          {formatPaise(finding.detected_amount_paise)}
        </span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-hisaab-muted">{finding.explanation}</p>
      {finding.expected_gst_paise !== null && finding.expected_gst_paise > 0 && (
        <p className="mt-1 text-xs tabular-nums text-hisaab-muted">
          Expected GST: {formatPaise(finding.expected_gst_paise)}
        </p>
      )}
    </div>
  )
}

function Sparkline({
  values,
  labels,
}: {
  values: number[]
  labels: string[]
}) {
  if (values.length === 0) return null
  const max = Math.max(...values)
  const min = Math.min(...values)
  const range = max - min || 1
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1 || 1)) * 100
      const y = 100 - ((v - min) / range) * 100
      return `${x},${y}`
    })
    .join(' ')
  const first = values[0]
  const last = values[values.length - 1]
  const trend = last >= first ? '↑' : '↓'
  return (
    <div className="h-24 w-full flex items-end gap-1 px-2 pb-2 text-xs text-muted">
      <svg
        className="w-full h-16 text-success"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points={points} />
      </svg>
      <div className="flex justify-between mt-1 font-mono tabular-nums text-ink">
        <span>{first}</span>
        <span>{trend} {last}</span>
      </div>
      <div className="flex justify-between text-[10px] opacity-60">
        {labels.length > 0 ? <span>{labels[0]}</span> : <span>—</span>}
        {labels.length > 0 ? <span>{labels[labels.length - 1]}</span> : <span>—</span>}
      </div>
    </div>
  )
}

export default function DashboardView({ csrf, onNavigate }: DashboardViewProps) {
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [run, setRun] = useState<RunDetail | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [loading, setLoading] = useState(false)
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
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load dashboard.')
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
    [categoryTotals]
  )

  const totalSpend = useMemo(() => categoryRows.reduce((sum, row) => sum + row.paise, 0), [categoryRows])

  const doughnutData = useMemo(
    () => ({
      labels: categoryRows.map((row) => row.label.replace(/_/g, ' ')),
      datasets: [
        {
          data: categoryRows.map((row) => row.paise / 100),
          backgroundColor: CHART_COLOURS.slice(0, categoryRows.length),
          borderWidth: 0,
        },
      ],
    }),
    [categoryRows]
  )

  const doughnutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '64%',
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: {
            font: { family: 'Inter, system-ui, sans-serif', size: 12 },
            color: '#0F172A',
            padding: 16,
            usePointStyle: true,
          },
        },
        tooltip: {
          enabled: true,
          callbacks: {
            label(context: { label?: string; parsed?: number }) {
              const value = typeof context.parsed === 'number' ? context.parsed : 0
              return ` ${context.label}: ₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
            },
          },
        },
      },
    }),
    []
  )

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <p className="text-sm text-hisaab-muted">Loading dashboard…</p>
      </div>
    );
  }

  const stats = run?.stats
  const matched = Number(stats?.auto_groups ?? 0)
  const toCheck = Number(stats?.suggested_groups ?? 0)
  const notMatched = Number(stats?.open_count ?? 0)
  const subCount = Number(stats?.subscription_finding_count ?? 0)
  const subMonthly = Number(stats?.subscription_monthly_paise ?? 0)
  const subAnnual = Number(stats?.subscription_annual_paise ?? 0)

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-hisaab-ink">Dashboard</h1>
        <p className="mt-1 text-sm text-hisaab-muted">
          {run
            ? 'Your latest reconciliation at a glance. Every number opens to its evidence.'
            : 'Your reconciliation summary will appear here once you run your first analysis.'}
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-card bg-hisaab-problem-bg p-3 text-sm text-hisaab-problem">
          {error}
        </div>
      )}

      {!run ? (
        <Card padded>
          <CardHeader>
            <div className="flex flex-col items-center justify-center gap-3">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-tint text-primary">
                <UploadIcon className="h-6 w-6" />
              </span>
              <CardTitle>Nothing to show yet</CardTitle>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
                Upload your bank statement and your Google Pay statement, confirm both, and your results will appear here.
              </p>
            </div>
          </CardHeader>
          <CardBody>
            {onNavigate && (
              <Button onClick={() => onNavigate('upload')} className="mt-4">
                Upload your first statement
              </Button>
            )}
          </CardBody>
        </Card>
      )
      :
      (
        <>
          {/* Summary cards — max four, per design system */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={<CheckCircleIcon className="h-5 w-5" />}
              label="Matched"
              value={matched}
              subtitle="auto-matched with evidence"
              tone="teal"
            />
            <StatCard
              icon={<EyeIcon className="h-5 w-5" />}
              label="Please check"
              value={toCheck}
              subtitle="waiting for your yes or no"
              tone="amber"
            />
            <StatCard
              icon={<HelpIcon className="h-5 w-5" />}
              label="Not matched"
              value={notMatched}
              subtitle="each with a plain reason"
              tone="slate"
            />
            <StatCard
              icon={<ReceiptIcon className="h-5 w-5" />}
              label="Bank charges"
              value={feeFindings.length}
              subtitle="charges you may have missed"
              tone="fee"
            />
            <StatCard
              icon={<EyeIcon className="h-5 w-5" />}
              label="Subscriptions"
              value={subCount}
              subtitle={`₹${(subMonthly / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/mo · ₹${(subAnnual / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/yr`}
              tone="fee"
            />
          </div>

          {/* Matched trend over recent runs */}
          <section className="mt-6 rounded-card border border-hisaab-border bg-white p-5">
            <CardHeader>
              <CardTitle>Matched over time</CardTitle>
              <p className="mt-1 text-sm text-muted">Auto-matched groups in recent reconciliation runs.</p>
            </CardHeader>
            <CardBody>
              <Sparkline values={runs.map((r) => Number(r.stats?.auto_groups ?? 0))} labels={runs.map((r) => formatDate(r.created_at).slice(0, 16))} />
            </CardBody>
          </section>

          {/* Spend by category */}
          <section className="mt-6 rounded-card border border-hisaab-border bg-white p-5">
            <h2 className="text-sm font-semibold text-hisaab-ink">Spending by category</h2>
            {categoryRows.length === 0 ? (
              <p className="mt-3 text-sm text-hisaab-muted">
                No spending data yet. Categories appear after a reconciliation run.
              </p>
            ) : (
              <div className="mt-4 grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="relative mx-auto w-full max-w-sm [aspect-ratio:1/1]">
                  <Doughnut data={doughnutData} options={doughnutOptions} />
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-10">
                    <span className="text-xs text-muted">Total spend</span>
                    <span className="text-lg font-bold tabular-nums text-ink">
                      {formatPaise(totalSpend)}
                    </span>
                  </div>
                </div>
                {/* Data table alternative (accessibility + readability) */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-hisaab-border text-left text-xs text-hisaab-muted">
                        <th className="pb-2 font-medium">Category</th>
                        <th className="pb-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categoryRows.map((row, index) => (
                        <tr key={row.label} className="border-b border-hisaab-border/60 last:border-0">
                          <td className="py-2 pr-3">
                            <span className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: CHART_COLOURS[index % CHART_COLOURS.length] }}
                                aria-hidden="true"
                              />
                              <span className="capitalize text-hisaab-ink">
                                {row.label.replace(/_/g, ' ')}
                              </span>
                            </span>
                          </td>
                          <td className="py-2 text-right font-semibold tabular-nums text-hisaab-ink">
                            {formatPaise(row.paise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Fee findings */}
          <section className="mt-6 rounded-card border border-hisaab-border bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-hisaab-ink">
                <ReceiptIcon className="h-4 w-4 text-hisaab-fee" />
                Charges you may have missed
              </h2>
              <span className="rounded-full bg-hisaab-fee-bg px-2.5 py-0.5 text-xs font-semibold tabular-nums text-hisaab-fee">
                {feeFindings.length} finding{feeFindings.length !== 1 ? 's' : ''}
              </span>
            </div>
            {feeFindings.length === 0 ? (
              <p className="mt-3 text-sm text-hisaab-muted">
                No bank charges detected in this run. If your statement has fees, they will show up
                here with the rule and GST worked out.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {feeFindings.map((finding) => (
                  <FeeFindingRow key={finding.id} finding={finding} />
                ))}
              </div>
            )}
          </section>

          {/* Subscriptions you may have missed */}
          <section className="mt-6 rounded-card border border-hisaab-border bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-hisaab-ink">
                <EyeIcon className="h-4 w-4 text-hisaab-fee" />
                Hidden subscriptions
              </h2>
              <span className="rounded-full bg-hisaab-fee-bg px-2.5 py-0.5 text-xs font-semibold tabular-nums text-hisaab-fee">
                {subCount} finding{subCount !== 1 ? 's' : ''}
              </span>
            </div>
            {subCount === 0 ? (
              <p className="mt-3 text-sm text-hisaab-muted">
                No recurring subscriptions detected yet. After a reconciliation run, subscriptions
                like Netflix, Spotify, gym, or cloud storage that repeat monthly will show up here
                with your estimated monthly and yearly cost.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {(run.subscription_findings || []).map((finding) => (
                  <div
                    key={finding.id}
                    className="rounded-control border border-hisaab-border bg-white p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-hisaab-fee-bg px-2 py-0.5 font-mono text-xs text-hisaab-fee">
                          {finding.rule_id || 'S'}
                        </span>
                        <h4 className="text-sm font-bold capitalize text-hisaab-ink">
                          {finding.subscription_type.replace(/_/g, ' ')}
                        </h4>
                        <span className="text-sm font-semibold tabular-nums text-hisaab-ink">
                          ₹{(finding.monthly_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/mo
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-hisaab-muted">
                      {finding.explanation}
                    </p>
                    <p className="mt-1 text-xs text-hisaab-muted">
                      {finding.occurrence_count} occurrence{finding.occurrence_count !== 1 ? 's' : ''} from{' '}
                      {finding.first_date} to {finding.last_date} · avg gap {finding.avg_gap_days} day(s)·
                      estimated ₹{(finding.annual_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}/year
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Run details (collapsible) */}
          <details className="mt-6 rounded-card border border-hisaab-border bg-white">
            <summary className="cursor-pointer rounded-card p-4 text-sm font-semibold text-hisaab-ink">
              Run details
            </summary>
            <div className="border-t border-hisaab-border px-4 pb-4 pt-3">
              <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                <div className="flex justify-between gap-3">
                  <dt className="text-hisaab-muted">Window</dt>
                  <dd className="tabular-nums text-hisaab-ink">{run.window_days} day(s)</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-hisaab-muted">Refund window</dt>
                  <dd className="tabular-nums text-hisaab-ink">{run.refund_window_days} day(s)</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-hisaab-muted">Ruleset</dt>
                  <dd className="font-mono text-xs text-hisaab-ink">{run.ruleset_version}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-hisaab-muted">Created</dt>
                  <dd className="text-hisaab-ink">
                    {run.created_at.replace('T', ' ').replace(/Z$/, ' UTC')}
                  </dd>
                </div>
                {privacy && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-hisaab-muted">Session</dt>
                    <dd className="text-hisaab-ink">
                      {privacy.mode}
                      {privacy.session_expires_at
                        ? ` · ends ${privacy.session_expires_at.replace('T', ' ').replace(/Z$/, ' UTC')}`
                        : ''}
                    </dd>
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
