import type { ReactNode } from 'react'

type Tone = 'teal' | 'amber' | 'slate' | 'fee'

const TONE_CLASSES: Record<Tone, string> = {
  teal: 'bg-hisaab-teal-tint text-hisaab-teal',
  amber: 'bg-hisaab-amber-bg text-hisaab-amber',
  slate: 'bg-hisaab-fee-bg text-hisaab-fee',
  fee: 'bg-hisaab-fee-bg text-hisaab-fee',
}

interface StatCardProps {
  icon: ReactNode
  label: string
  value: string | number
  subtitle?: string
  tone?: Tone
}

export function StatCard({
  icon,
  label,
  value,
  subtitle,
  tone = 'teal',
}: StatCardProps) {
  return (
    <div className="rounded-card border border-hisaab-border bg-white p-4">
      <span className={`flex h-9 w-9 items-center justify-center rounded-control ${TONE_CLASSES[tone]}`}>
        {icon}
      </span>
      <p className="mt-3 text-2xl font-bold tabular-nums text-hisaab-ink">{value}</p>
      <p className="text-sm font-medium text-hisaab-ink">{label}</p>
      {subtitle && <p className="mt-0.5 text-xs text-hisaab-muted">{subtitle}</p>}
    </div>
  )
}
