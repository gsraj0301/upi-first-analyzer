import type { ReactNode } from 'react'
import { CheckCircleIcon, InfoIcon, XCircleIcon } from '../Icons'

interface AlertProps {
  children: ReactNode
  tone?: 'danger' | 'warning' | 'success' | 'info'
  title?: string
  className?: string
}

const TONE_CLASSES: Record<string, string> = {
  danger: 'border-danger/25 bg-danger-soft text-danger',
  warning: 'border-review/30 bg-review-soft text-review-ink',
  success: 'border-matched/20 bg-matched-soft text-matched',
  info: 'border-fee/20 bg-fee-soft text-fee-ink',
}

export function Alert({ children, tone = 'info', title, className }: AlertProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={['flex items-start gap-3 rounded-card border p-4 text-sm', TONE_CLASSES[tone], className]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {tone === 'danger' ? (
          <XCircleIcon className="h-4 w-4" />
        ) : tone === 'warning' ? (
          <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-xs leading-none font-bold">
            !
          </span>
        ) : tone === 'success' ? (
          <CheckCircleIcon className="h-4 w-4" />
        ) : (
          <InfoIcon className="h-4 w-4" />
        )}
      </span>
      <div className="min-w-0">
        {title && <p className="mb-0.5 font-semibold text-ink">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  )
}
