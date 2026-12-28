import type { InputHTMLAttributes, Ref } from 'react'
import { forwardRef } from 'react'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string
  error?: string
  hint?: string
  className?: string
  size?: 'sm' | 'md'
}

const SIZES: Record<string, string> = {
  sm: 'h-9 px-2.5 text-xs',
  md: 'h-11 px-3 py-2 text-sm',
}

const BASE =
  'block w-full rounded-control border border-hisaab-border bg-surface-light px-3 py-2 text-sm text-ink placeholder-hisaab-muted focus:border-primary focus:ring-1 focus:ring-primary/50 focus:outline-none disabled:bg-hisaab-paper disabled:text-hisaab-muted disabled:cursor-not-allowed transition-colors duration-150'

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, id, size = 'md', ...props }, ref) => {
    const inputId = id || `input-${Math.random().toString(36).slice(2, 9)}`
    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="mb-1 block text-xs font-medium text-hisaab-muted"
          >
            {label}
          </label>
        )}
        <input
          ref={ref as Ref<HTMLInputElement>}
          id={inputId}
          className={[BASE, SIZES[size], error && 'border-danger text-danger', className].filter(Boolean).join(' ')}
          {...props}
        />
        {error && (
          <p className="mt-1 text-xs text-danger">{error}</p>
        )}
        {hint && !error && (
          <p className="mt-1 text-xs text-hisaab-muted">{hint}</p>
        )}
      </div>
    )
  }
)

Input.displayName = 'Input'
