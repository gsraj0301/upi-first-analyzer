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
  sm: 'min-h-[44px] px-3 text-sm',
  md: 'min-h-[48px] px-3.5 text-base',
}

const BASE =
  'block w-full rounded-control border border-line bg-white py-2 text-ink placeholder:text-ink-muted/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:bg-paper disabled:text-ink-muted disabled:cursor-not-allowed transition-colors duration-150'

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, id, size = 'md', ...props }, ref) => {
    const inputId = id || `input-${Math.random().toString(36).slice(2, 9)}`
    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
            {label}
          </label>
        )}
        <input
          ref={ref as Ref<HTMLInputElement>}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          className={[BASE, SIZES[size], error && 'border-danger focus:border-danger focus:ring-danger/25', className]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
        {error && (
          <p id={`${inputId}-error`} className="mt-1.5 flex items-center gap-1.5 text-sm text-danger">
            <span aria-hidden="true">!</span>
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${inputId}-hint`} className="mt-1.5 text-sm text-ink-muted">
            {hint}
          </p>
        )}
      </div>
    )
  },
)

Input.displayName = 'Input'
