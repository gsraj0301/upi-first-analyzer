import type { ReactNode } from 'react'
import { Button } from './ui'

export interface ReceiptRow {
  label: string
  value: string
}

export function PrivacyReceipt({
  rows,
  note,
  heading = 'HISAAB RECEIPT',
  onDelete,
  deleteLabel = 'Delete everything now',
  children,
}: {
  rows: ReceiptRow[]
  note?: string
  heading?: string
  onDelete?: () => void
  deleteLabel?: string
  children?: ReactNode
}) {
  return (
    <div className="relative">
      <div className="receipt-edge rounded-sheet border border-line bg-paper px-5 pb-7 pt-5 font-mono text-sm leading-relaxed text-ink shadow-card sm:px-6">
        <p className="text-center text-xs font-bold tracking-[0.22em] text-ink">{heading}</p>
        <div className="my-3 border-t border-dashed border-ink/25" aria-hidden="true" />
        <dl className="space-y-2">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-4">
              <dt className="shrink-0 text-ink-muted">{row.label}</dt>
              <dd className="min-w-0 text-right font-semibold tnum text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
        {note && <p className="mt-3 text-xs leading-relaxed text-ink-muted">{note}</p>}
        <div className="my-3 border-t border-dashed border-ink/25" aria-hidden="true" />
        {onDelete && (
          <Button variant="secondary" size="sm" onClick={onDelete} className="w-full font-sans">
            {deleteLabel}
          </Button>
        )}
        {children}
      </div>
    </div>
  )
}
