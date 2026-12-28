import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'secondary'

const VARIANTS: Record<string, string> = {
  primary:
    'bg-primary text-white shadow-sm hover:bg-primary-dark transition-colors duration-150 disabled:cursor-not-allowed disabled:bg-muted disabled:text-hisaab-muted',
  outline:
    'border border-hisaab-border bg-surface-light text-ink hover:bg-hisaab-teal-tint/60 hover:text-primary-dark transition-colors duration-150 disabled:cursor-not-allowed disabled:border-hisaab-border disabled:text-hisaab-muted disabled:bg-white',
  ghost:
    'text-hisaab-muted hover:bg-hisaab-paper hover:text-ink transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
  danger:
    'border border-hisaab-border bg-danger-tint text-danger hover:bg-danger transition-colors duration-150 disabled:cursor-not-allowed disabled:border-hisaab-border disabled:text-hisaab-muted disabled:bg-white',
  secondary:
    'border border-hisaab-border bg-hisaab-paper text-ink hover:bg-hisaab-teal-tint hover:text-primary-dark transition-colors duration-150 disabled:cursor-not-allowed disabled:border-hisaab-border disabled:text-hisaab-muted disabled:bg-white',
}

const SIZES: Record<string, string> = {
  sm: 'h-9 px-2.5 text-xs',
  md: 'h-11 px-3 py-2 text-sm',
  lg: 'h-12 px-4 text-sm font-semibold',
}

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'size'> {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  className?: string
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={[
        'inline-flex items-center justify-center rounded-control font-medium transition-colors duration-150',
        VARIANTS[variant],
        SIZES[size],
        loading ? 'opacity-70 cursor-wait' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {loading ? (
        <>
          <span className="relative flex items-center gap-1">
            <Spinner size="sm" className="text-white" />
            {children}
          </span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

function Spinner({ size = 'md', className }: { size?: 'sm' | 'md'; className?: string }) {
  const sizeClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
  return (
    <svg
      className={`animate-spin ${sizeClass} ${className || ''}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      ></circle>
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      ></path>
    </svg>
  )
}
