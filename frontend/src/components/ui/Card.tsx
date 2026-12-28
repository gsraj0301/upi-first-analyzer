import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  className?: string
  padded?: boolean
  borderTone?: 'border' | 'problem' | 'none'
}

export function Card({
  children,
  className,
  padded = true,
  borderTone = 'border',
}: CardProps) {
  const borderClass =
    borderTone === 'problem'
      ? 'border-hisaab-problem/20 bg-hisaab-problem-bg/50'
      : borderTone === 'none'
        ? 'bg-white'
        : 'border border-hisaab-border bg-white'
  return (
    <div
      className={[
        'rounded-card',
        borderClass,
        padded ? 'p-4' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  )
}

interface CardHeaderProps {
  children: ReactNode
  className?: string
}

export function CardHeader({ children, className }: CardHeaderProps) {
  return (
    <div className={['mb-2 flex items-center justify-between', className].filter(Boolean).join(' ')}>
      {children}
    </div>
  )
}

interface CardTitleProps {
  children: ReactNode
  className?: string
}

export function CardTitle({ children, className }: CardTitleProps) {
  return (
    <h3 className={['text-sm font-semibold text-hisaab-ink', className].filter(Boolean).join(' ')}>
      {children}
    </h3>
  )
}

interface CardBodyProps {
  children: ReactNode
  className?: string
}

export function CardBody({ children, className }: CardBodyProps) {
  return <div className={className}>{children}</div>
}
