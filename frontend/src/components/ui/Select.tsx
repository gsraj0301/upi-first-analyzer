import type { SelectHTMLAttributes } from 'react'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string
  error?: string
  hint?: string
  className?: string
  size?: 'sm' | 'md'
}

const SIZES: Record<string, string> = {
  sm: 'min-h-[44px] px-3 text-sm',
  md: 'min-h-[48px] px-3.5 text-base',
}

export function Select({
  className,
  label,
  error,
  hint,
  id,
  size = 'md',
  ...props
}: SelectProps) {
  const selectId = id || `select-${Math.random().toString(36).slice(2, 9)}`
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={`block w-full rounded-control border border-line bg-white py-2 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-paper disabled:text-ink-muted ${SIZES[size]} ${error ? 'border-danger' : ''} ${className || ''}`}
        {...props}
      />
      {error && <p className="mt-1.5 text-sm text-danger">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-sm text-ink-muted">{hint}</p>}
    </div>
  )
}
