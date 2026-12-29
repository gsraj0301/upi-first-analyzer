import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'destructive' | 'secondary'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-brand text-white shadow-sm hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted',
  outline:
    'border border-line bg-white text-ink hover:border-brand/50 hover:bg-brand-soft/60 hover:text-brand-deep disabled:cursor-not-allowed disabled:border-line disabled:text-ink-muted disabled:bg-white',
  secondary:
    'border border-brand/30 bg-white text-brand-deep hover:border-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:border-line disabled:text-ink-muted disabled:bg-white',
  ghost:
    'text-ink-muted hover:bg-brand-soft/70 hover:text-brand-deep disabled:cursor-not-allowed disabled:opacity-50',
  destructive:
    'border border-danger/40 bg-white text-danger hover:border-danger hover:bg-danger-soft disabled:cursor-not-allowed disabled:border-line disabled:bg-white disabled:text-ink-muted',
  danger:
    'bg-danger text-white hover:bg-[#933326] disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted',
}

const SIZES: Record<string, string> = {
  sm: 'min-h-[44px] px-3.5 text-sm',
  md: 'min-h-[44px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] px-6 text-base',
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
  type,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      disabled={disabled || loading}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors duration-150',
        VARIANTS[variant],
        SIZES[size],
        loading ? 'cursor-wait opacity-80' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {loading ? (
        <>
          <Spinner size="sm" className="text-current" />
          {children}
        </>
      ) : (
        children
      )}
    </button>
  )
}

export function Spinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const sizeClass = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'
  return (
    <svg
      className={`animate-spin ${sizeClass} ${className || ''}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  )
}
