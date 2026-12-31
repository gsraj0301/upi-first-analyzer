import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type {
  DocumentRow,
  DocumentSummary,
  IssuesSummary,
  PrivacyReceipt as PrivacyReceiptData,
  RowCheck,
} from '../lib/api'
import { fieldLabel, formatDate, formatDateTime, humanize } from '../lib/format'
import {
  balanceChainLabel,
  fileKindLabel,
  providerLabel,
  rowStatusLabel,
  rowStatusTone,
  type StatusTone,
} from '../lib/status'
import {
  CheckCircleIcon,
  DashedCircleIcon,
  InfoIcon,
  XCircleIcon,
} from './Icons'
import { PageHeading } from './PageHeading'
import { PrivacyReceipt } from './PrivacyReceipt'
import { StatusChip } from './ui/StatusChip'
import { Alert, Button, Card, Input } from './ui'

type PreviewViewProps = {
  documentSummary: DocumentSummary
  issues: IssuesSummary
  rows: DocumentRow[]
  receipt: PrivacyReceiptData | null
  apiError: string | null
  loading: boolean
  editingRowId: string | null
  edits: Record<string, string>
  setEditingRowId: (value: string | null) => void
  setEdits: (value: Record<string, string>) => void
  onSaveRow: (rowId: string) => void
  onSkipRow: (rowId: string) => Promise<void>
  onConfirm: () => void
  onRequestDelete: () => void
}

const CHECK_MESSAGES: Record<string, string> = {
  balance_mismatch: "This balance doesn't follow from the row above.",
  closing_balance_mismatch: "The closing balance in the statement header doesn't match the last row.",
  opening_balance_missing: "The opening balance isn't in the statement header, so the first row can't be checked.",
  balance_unavailable: "We couldn't read the balance in this row.",
  unparsed_date: "We couldn't read the date in this row.",
  unparsed_amount: "We couldn't read the amount in this row.",
  conflicting_direction: "Both withdrawal and deposit have an amount. Only one can be filled.",
  missing_direction: "We couldn't tell whether this was money in or money out.",
  required_fields: "This row is missing a narration.",
  date_sanity: "This date looks unusual for the statement period.",
  duplicate_row: "This looks like the same transaction as an earlier row.",
  date_out_of_order: "This date is earlier than the row before it.",
  ref_masked: "The reference is masked, so it can't be used for an exact match.",
  ref_missing: "We couldn't find a UPI reference in this row.",
  unknown_bank_hint: "We couldn't read the linked account hint in this row.",
}

function checkTone(check: RowCheck): StatusTone {
  return check.severity === 'error' ? 'danger' : 'review'
}

function checkMessage(check: RowCheck): string {
  return CHECK_MESSAGES[check.code] || check.message
}

function balanceTone(status: string): StatusTone {
  if (status === 'ok') return 'matched'
  if (status === 'mismatch') return 'danger'
  if (status === 'unverified') return 'review'
  return 'neutral'
}

function balanceIcon(status: string) {
  if (status === 'ok') return <CheckCircleIcon className="h-3.5 w-3.5" />
  if (status === 'mismatch') return <XCircleIcon className="h-3.5 w-3.5" />
  if (status === 'unverified') return <DashedCircleIcon className="h-3.5 w-3.5" />
  return <InfoIcon className="h-3.5 w-3.5" />
}

function notStoredLabel(value: string): string {
  switch (value) {
    case 'uploaded_file':
      return 'Original file'
    case 'pdf_password':
      return 'PDF password'
    case 'full_account_number':
      return 'Full account number'
    default:
      return humanize(value)
  }
}

export default function PreviewView({
  documentSummary,
  issues,
  rows,
  receipt,
  apiError,
  loading,
  editingRowId,
  edits,
  setEditingRowId,
  setEdits,
  onSaveRow,
  onSkipRow,
  onConfirm,
  onRequestDelete,
}: PreviewViewProps) {
  const navigate = useNavigate()
  const [skipConfirmId, setSkipConfirmId] = useState<string | null>(null)
  const [skippingId, setSkippingId] = useState<string | null>(null)

  const confirmed = documentSummary.status === 'confirmed'
  const [showAll, setShowAll] = useState(
    () => confirmed || issues.flagged_rows === 0
  )

  const orderedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const aWeight = a.status === 'flagged' ? 0 : 1
      const bWeight = b.status === 'flagged' ? 0 : 1
      return aWeight - bWeight || a.ordinal - b.ordinal
    })
  }, [rows])

  const visibleRows = useMemo(() => {
    if (showAll) return orderedRows
    return orderedRows.filter((row) => row.status === 'flagged')
  }, [orderedRows, showAll])

  const handleSkip = async (rowId: string) => {
    setSkippingId(rowId)
    try {
      await onSkipRow(rowId)
      setSkipConfirmId(null)
    } finally {
      setSkippingId(null)
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Review"
        title="Rows that need attention"
        description="Most rows were read cleanly. Only rows with a problem are shown here — fix what we got wrong or skip it, then confirm the statement."
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="neutral" icon={<span className="text-xs font-bold">{providerLabel(documentSummary.provider)}</span>}>
            {fileKindLabel(documentSummary.kind)}
          </StatusChip>
          <StatusChip tone="neutral">
            {documentSummary.period_start && documentSummary.period_end
              ? `${formatDate(documentSummary.period_start)} – ${formatDate(documentSummary.period_end)}`
              : 'Period not read'}
          </StatusChip>
          <StatusChip tone="neutral">
            Account ••••{documentSummary.account_masked || '—'}
          </StatusChip>
          <StatusChip tone={balanceTone(issues.balance_chain)} icon={balanceIcon(issues.balance_chain)}>
            {balanceChainLabel(issues.balance_chain)}
          </StatusChip>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-control border border-line bg-paper px-3 py-2.5">
            <dt className="text-xs text-ink-muted">Rows read</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{issues.total_rows}</dd>
          </div>
          <div className="rounded-control border border-line bg-paper px-3 py-2.5">
            <dt className="text-xs text-ink-muted">Flagged</dt>
            <dd className={`mt-0.5 text-xl font-semibold tabular-nums ${issues.flagged_rows ? 'text-review-ink' : 'text-ink'}`}>
              {issues.flagged_rows}
            </dd>
          </div>
          <div className="rounded-control border border-line bg-paper px-3 py-2.5">
            <dt className="text-xs text-ink-muted">Errors to fix</dt>
            <dd className={`mt-0.5 text-xl font-semibold tabular-nums ${issues.errors ? 'text-danger' : 'text-ink'}`}>
              {issues.errors}
            </dd>
          </div>
          <div className="rounded-control border border-line bg-paper px-3 py-2.5">
            <dt className="text-xs text-ink-muted">Warnings</dt>
            <dd className={`mt-0.5 text-xl font-semibold tabular-nums ${issues.warnings ? 'text-review-ink' : 'text-ink'}`}>
              {issues.warnings}
            </dd>
          </div>
        </dl>
      </Card>

      {apiError && (
        <Alert tone="danger" title="Something went wrong" className="mb-6">
          {apiError}
        </Alert>
      )}

      {confirmed && (
        <Alert tone="success" title="This statement is confirmed" className="mb-6">
          <p>You can add the other statement, or see what matches so far.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/upload')}>
              Upload another statement
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/reconcile')}>
              Go to matches
            </Button>
          </div>
        </Alert>
      )}

      <div className="space-y-4">
        {visibleRows.length > 0 && issues.total_rows > 0 && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-ink-muted">
              {visibleRows.length === issues.total_rows
                ? 'All rows'
                : `${visibleRows.length} of ${issues.total_rows} rows shown`}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAll((prev) => !prev)}
            >
              {showAll ? 'Show only rows needing attention' : `Show all ${issues.total_rows} rows`}
            </Button>
          </div>
        )}
        {visibleRows.length === 0 && (
          <div className="rounded-card border border-dashed border-line bg-ruled-paper px-6 py-10 text-center">
            {issues.total_rows === 0 ? (
              <p className="text-sm text-ink-muted">No rows were read from this file.</p>
            ) : (
              <>
                <p className="text-sm font-semibold text-ink">
                  Nothing needs your attention.
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  All rows were read cleanly, so there is nothing to fix or skip.
                </p>
                {issues.total_rows > 0 && issues.flagged_rows === 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setShowAll(true)}
                  >
                    Show all {issues.total_rows} rows
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {visibleRows.map((row) => {
          const flagged = row.status === 'flagged'
          const editing = editingRowId === row.id
          return (
            <article
              key={row.id}
              className={`rounded-card border p-5 ${
                flagged ? 'border-review/40 bg-review-soft/25' : 'border-line bg-white'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-ink">Row {row.ordinal}</h2>
                <StatusChip
                  tone={rowStatusTone(row.status)}
                  icon={
                    row.status === 'flagged' ? (
                      <DashedCircleIcon className="h-3.5 w-3.5" />
                    ) : row.status === 'skipped' ? (
                      <InfoIcon className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {rowStatusLabel(row.status)}
                </StatusChip>
              </div>

              {row.checks.length > 0 && (
                <div className="mb-4 space-y-2">
                  {row.checks.map((check, index) => {
                    const tone = checkTone(check)
                    return (
                      <div
                        key={`${check.rule_id}-${check.code}-${index}`}
                        className={`flex items-start gap-2.5 rounded-control border px-3 py-2.5 text-sm ${
                          tone === 'danger'
                            ? 'border-danger/25 bg-danger-soft text-danger'
                            : 'border-review/30 bg-review-soft text-review-ink'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0" aria-hidden="true">
                          {tone === 'danger' ? (
                            <XCircleIcon className="h-4 w-4" />
                          ) : (
                            <DashedCircleIcon className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium">{checkMessage(check)}</p>
                          <p className="mt-0.5 text-xs opacity-80">
                            Rule {check.rule_id}
                            {check.fields.length > 0
                              ? ` · look at ${check.fields.map(fieldLabel).join(', ')}`
                              : ''}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {Object.entries(row.cells).map(([key, value]) => (
                  <div
                    key={key}
                    className={key === 'narration' || key === 'detail' ? 'sm:col-span-2' : ''}
                  >
                    <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                      {fieldLabel(key)}
                    </dt>
                    <dd className="mt-0.5 break-words text-sm text-ink">
                      {editing ? (
                        <Input
                          aria-label={fieldLabel(key)}
                          value={edits[key] ?? value}
                          onChange={(event) => setEdits({ ...edits, [key]: event.target.value })}
                          size="sm"
                          disabled={loading}
                        />
                      ) : value ? (
                        value
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {editing ? (
                  <>
                    <Button size="sm" onClick={() => onSaveRow(row.id)} disabled={loading}>
                      {loading ? 'Saving…' : 'Save row'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingRowId(null)
                        setEdits({})
                      }}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    {flagged && !confirmed && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingRowId(row.id)
                          setEdits(row.cells)
                        }}
                      >
                        Fix row
                      </Button>
                    )}
                    {!confirmed && row.status !== 'skipped' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={loading}
                        onClick={() => setSkipConfirmId(row.id)}
                      >
                        Skip row
                      </Button>
                    )}
                  </>
                )}
              </div>

              {skipConfirmId === row.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-control border border-line bg-white p-3">
                  <p className="text-sm text-ink-muted">
                    Skip this row? It will be left out of matching.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={skippingId === row.id}
                    onClick={() => void handleSkip(row.id)}
                  >
                    {skippingId === row.id ? 'Skipping…' : 'Yes, skip row'}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSkipConfirmId(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </article>
          )
        })}
      </div>

      <div className="mt-6 flex flex-col gap-3 rounded-card border border-line bg-white p-5 sm:flex-row sm:flex-wrap sm:items-center">
        <Button variant="outline" onClick={() => navigate('/privacy-centre')}>
          Privacy centre
        </Button>
        <Button variant="destructive" onClick={onRequestDelete}>
          Delete document
        </Button>
        <Button
          disabled={loading || issues.errors > 0 || confirmed}
          onClick={onConfirm}
          size="lg"
          className="w-full sm:ml-auto sm:w-auto"
        >
          {confirmed
            ? 'Confirmed'
            : issues.errors > 0
              ? `Fix ${issues.errors} error${issues.errors !== 1 ? 's' : ''} first`
              : loading
                ? 'Confirming…'
                : 'Confirm document'}
        </Button>
      </div>

      {receipt && (
        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Privacy Receipt</p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
                What we did with this file
              </h2>
            </div>
            <p className="text-xs text-ink-muted">Generated {formatDateTime(receipt.generated_at)}</p>
          </div>
          <PrivacyReceipt
            rows={[
              {
                label: 'File read',
                value: `${fileKindLabel(receipt.file.kind)} · ${providerLabel(receipt.file.provider)} · ${receipt.file.size_kb} KB`,
              },
              {
                label: 'Rows read',
                value: `${receipt.read.rows}${
                  receipt.read.period_start && receipt.read.period_end
                    ? ` (${formatDate(receipt.read.period_start)} – ${formatDate(receipt.read.period_end)})`
                    : ''
                }`,
              },
              {
                label: 'Kept',
                value: `${receipt.stored.documents} document, ${receipt.stored.import_rows} rows, ${receipt.stored.transactions} transactions`,
              },
              {
                label: 'Not stored',
                value: receipt.not_stored.map(notStoredLabel).join(', '),
              },
              {
                label: 'Account shown as',
                value: `••••${receipt.account_masked || '—'}`,
              },
              {
                label: 'Expires',
                value: formatDateTime(receipt.expires_at),
              },
            ]}
            note="Your original file was read in memory and never written to storage."
            onDelete={onRequestDelete}
            deleteLabel="Delete this document and its rows now"
          />
        </section>
      )}
    </div>
  )
}
