import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  getReconciliation,
  listReconciliations,
  privacySummary,
  type FeeFinding,
  type PrivacySummary,
  type RunDetail,
} from '../lib/api'
import { Doughnut } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, Tooltip, Legend, ArcElement } from 'chart.js'

ChartJS.register(CategoryScale, Tooltip, Legend, ArcElement)

function formatPaise(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}
`
}

function formatCount(n: number) {
  return String(n)
}

const CHART_COLOURS = [
  '#0F766E', // teal
  '#3B5B8C', // slate-blue
  '#C58A1B', // ochre
  '#B5533C', // clay
  '#7FA38A', // sage
  '#94A3B8', // grey
]

function StatCard({
  label,
  value,
  subtitle,
}: {
  label: string
  value: string | number
  subtitle?: string
}) {
  return (
    <div className="rounded-xl border border-hisaab-border bg-white p-4">
      <p className="text-xs text-hisaab-muted">{label}</p>
      <p className="text-xl font-bold text-hisaab-ink">{value}</p>
      {subtitle && <p className="text-xs text-hisaab-muted">{subtitle}</p>}
    </div>
  )
}

function FeeFindingRow({ finding }: { finding: FeeFinding }) {
  return (
    <div className="rounded-lg border border-hisaab-border bg-hisaab-fee-bg p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="rounded-md bg-hisaab-fee-bg px-2 py-0.5 text-xs font-mono text-hisaab-fee">
          {finding.rule_id || 'F'}
        </span>
        <h4 className="text-sm font-bold text-hisaab-ink">
          {finding.fee_type.replace(/_/g, ' ')}
        </h4>
        <span className="text-xs font-semibold text-hisaab-ink">
          {formatPaise(finding.detected_amount_paise)}
        </span>
      </div>
      <p className="mt-1 text-sm text-hisaab-muted">{finding.explanation}</p>
      {finding.expected_gst_paise !== null && finding.expected_gst_paise > 0 && (
        <p className="mt-1 text-xs text-hisaab-muted">
          Expected GST: {formatPaise(finding.expected_gst_paise)}
        </p>
      )}
    </div>
  )
}

export default function DashboardView({ csrf }: { csrf: string }) {
  const [privacy, setPrivacy] = useState<PrivacySummary | null>(null)
  const [run, setRun] = useState<RunDetail | null>(null)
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
      if (!privacyResponse || !runResponse) return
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
  }, [csrf, load])

  const counts = privacy?.counts || {}
  const feeFindings = run?.fee_findings || []
  const categoryTotals = run?.stats?.category_totals || {}

  // Build doughnut data: spending (debit) by category
  const categoryLabels = useMemo(
    () =>
      Object.entries(categoryTotals)
        .filter(([, v]) => (v.debit_paise || 0) > 0)
        .map(([k]) => k),
    [categoryTotals]
  )
  const categoryValues = useMemo(
    () =>
      Object.entries(categoryTotals)
        .filter(([, v]) => (v.debit_paise || 0) > 0)
        .map(([, v]) => v.debit_paise || 0),
    [categoryTotals]
  )

  const doughnutData = useMemo(
    () => ({
      labels: categoryLabels,
      datasets: [
        {
          data: categoryValues,
          backgroundColor: CHART_COLOURS.slice(0, categoryLabels.length),
          borderWidth: 0,
        },
      ],
    }),
    [categoryLabels, categoryValues]
  )

  const doughnutOptions = useMemo(
    () => ({
      responsive: true,
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: {
            font: { family: 'Inter, system-ui, sans-serif', size: 12 },
            color: '#0F172A',
            padding: 20,
          },
        },
        tooltip: {
          enabled: true,
        },
      },
      layout: { padding: 20 },
    }),
    []
  )

  if (loading && !privacy) {
    return (
      <main className="min-h-screen bg-hisaab-paper text-hisaab-ink p-6">
        <p className="text-sm text-hisaab-muted">Loading dashboard…</p>
      </main>
    )
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-hisaab-ink">Dashboard</h2>
          <p className="text-sm text-hisaab-muted">
            Your reconciliation summary at a glance.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-hisaab-problem-bg p-3 mb-4 text-sm text-hisaab-problem">
          {error}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard
          label="Documents"
          value={formatCount(counts.documents || 0)}
          subtitle="uploaded & confirmed"
        />
        <StatCard
          label="Transactions"
          value={formatCount(counts.transactions || 0)}
          subtitle="normalised rows"
        />
        <StatCard
          label="Matched"
          value={formatCount(run?.stats?.group_types?.exact || 0)}
          subtitle="exact-ref pairs (M1)"
        />
        <StatCard
          label="Open items"
          value={formatCount(run?.stats?.open_count || 0)}
          subtitle="need your review"
        />
        <StatCard
          label="Fee findings"
          value={formatCount(feeFindings.length)}
          subtitle="charges you may have missed"
        />
        <StatCard
          label="Session"
          value={privacy?.mode || 'private'}
          subtitle={privacy?.session_expires_at ? `expires ${privacy.session_expires_at.replace('T', ' ').replace(/Z$/, ' UTC')}` : '—'}
        />
      </div>

      {/* Fee findings - "charges you may have missed" */}
      <section className="mb-6 rounded-xl border border-hisaab-border bg-white p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-hisaab-ink">
            Charges you may have missed
          </h3>
          <span className="text-xs font-semibold text-hisaab-ink bg-hisaab-fee-bg border border-hisaab-fee-bg px-2 py-0.5 rounded-md">
            {feeFindings.length} finding{feeFindings.length !== 1 ? 's' : ''}
          </span>
        </div>
        {feeFindings.length === 0 ? (
          <p className="text-sm text-hisaab-muted">No bank charges detected in this run.</p>
        ) : (
          <div className="space-y-2">
            {feeFindings.map((finding) => (
              <FeeFindingRow key={finding.id} finding={finding} />
            ))}
          </div>
        )}
      </section>

      {/* Spend by category doughnut */}
      <section className="rounded-xl border border-hisaab-border bg-white p-4">
        <h3 className="text-sm font-semibold text-hisaab-ink mb-4">
          Spending by category
        </h3>
        <div className="h-64">
          {categoryLabels.length === 0 ? (
            <p className="text-sm text-hisaab-muted">No spending data yet. Run reconciliation to categorise transactions.</p>
          ) : (
            <Doughnut
              data={doughnutData}
              options={doughnutOptions}
            />
          )}
        </div>
      </section>

      {/* Run metadata */}
      {run && (
        <section className="mt-6 rounded-xl border border-hisaab-border bg-white p-4">
          <h3 className="text-sm font-semibold text-hisaab-ink mb-3">Reconciliation run</h3>
          <dl className="text-sm text-hisaab-muted space-y-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex justify-between">
              <dt>Window</dt>
              <dd className="text-hisaab-ink">{run.window_days} day(s)</dd>
            </div>
            <div className="flex justify-between">
              <dt>Refund window</dt>
              <dd className="text-hisaab-ink">{run.refund_window_days} day(s)</dd>
            </div>
            <div className="flex justify-between">
              <dt>Ruleset</dt>
              <dd className="text-hisaab-ink">{run.ruleset_version}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Created</dt>
              <dd className="text-hisaab-ink">
                {run.created_at.replace('T', ' ').replace(/Z$/, ' UTC')}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {!run && !error && (
        <p className="rounded-xl border border-hisaab-border bg-white p-4 text-sm text-hisaab-muted">
          No reconciliation run yet. Upload and confirm both documents, then run reconciliation.
        </p>
      )}
    </div>
  )
}
