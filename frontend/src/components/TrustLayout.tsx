import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftIcon } from './Icons'

export const GITHUB_ISSUES = 'https://github.com/gsraj0301/upi-first-analyzer/issues'

export const TRUST_LINK_CLASS =
  'font-semibold text-brand-deep underline underline-offset-2 transition-colors duration-150 hover:text-brand'

export function TrustLayout({
  eyebrow,
  title,
  meta,
  toc,
  backTo,
  backLabel,
  onBack,
  children,
  footnote,
}: {
  eyebrow: string
  title: string
  meta: string
  toc: Array<{ id: string; label: string }>
  backTo?: string
  backLabel?: string
  onBack?: () => void
  children: ReactNode
  footnote?: ReactNode
}) {
  const backClass =
    'inline-flex min-h-[44px] items-center gap-1.5 rounded-control text-sm font-semibold text-brand-deep transition-colors duration-150 hover:text-brand'
  return (
    <div className="mx-auto max-w-page px-4 py-10 sm:px-6 sm:py-14">
      {onBack ? (
        <button type="button" onClick={onBack} className={backClass}>
          <ArrowLeftIcon className="h-4 w-4" />
          {backLabel || 'Back'}
        </button>
      ) : (
        <Link to={backTo || '/'} className={backClass}>
          <ArrowLeftIcon className="h-4 w-4" />
          {backLabel || 'Back'}
        </Link>
      )}

      <header className="mt-4 border-b border-line pb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{eyebrow}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink sm:text-4xl">{title}</h1>
        <p className="mt-3 text-sm text-ink-muted">{meta}</p>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <nav aria-label="On this page" className="lg:sticky lg:top-24">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-muted">
            On this page
          </p>
          <ul className="mt-3 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {toc.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="inline-flex min-h-[44px] items-center rounded-control px-2 py-1.5 text-sm text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand-deep"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article className="min-w-0 max-w-3xl space-y-5">{children}</article>
      </div>

      {footnote && (
        <p className="mt-10 max-w-3xl border-t border-line pt-5 text-xs leading-relaxed text-ink-muted">
          {footnote}
        </p>
      )}
    </div>
  )
}

export function TrustSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-card border border-line bg-white p-5 sm:p-6"
    >
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-muted">{children}</div>
    </section>
  )
}

export function TrustList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-line">{children}</ul>
}
