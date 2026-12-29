import type { ReactNode } from 'react'

type Tone = 'matched' | 'review' | 'slate' | 'fee' | 'teal' | 'amber'

const TONE_CLASSES: Record<Tone, string> = {
  matched: 'bg-matched-soft text-matched',
  review: 'bg-review-soft text-review-ink',
  slate: 'bg-paper text-ink-muted',
  fee: 'bg-fee-soft text-fee-ink',
  teal: 'bg-matched-soft text-matched',
  amber: 'bg-review-soft text-review-ink',
}

interface StatCardProps {
  icon: ReactNode
  label: string
  value: string | number
  subtitle?: string
  tone?: Tone
}

export function StatCard({ icon, label, value, subtitle, tone = 'matched' }: StatCardProps) {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-chip ${TONE_CLASSES[tone]}`}>
          {icon}
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold leading-none tracking-tight text-ink tnum">{value}</p>
      {subtitle && <p className="mt-2 text-xs leading-relaxed text-ink-muted">{subtitle}</p>}
    </div>
  )
}
