import type { ReactNode } from 'react'
import {
  ArrowRightIcon,
  ChartIcon,
  CheckCircleIcon,
  EyeIcon,
  FileOffIcon,
  HelpIcon,
  MergeIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  UploadIcon,
} from './Icons'

type LandingPageProps = {
  onStartPrivate: () => void
  apiError: string | null
  loading: boolean
}

const STEPS: Array<{ title: string; body: string; icon: ReactNode }> = [
  {
    title: 'Upload',
    body: 'Drop your bank statement (Excel, CSV or PDF) and your Google Pay statement (PDF).',
    icon: <UploadIcon className="h-5 w-5" />,
  },
  {
    title: 'Match',
    body: 'We compare every payment — references, amounts, fees, refunds — and never guess.',
    icon: <MergeIcon className="h-5 w-5" />,
  },
  {
    title: 'Review',
    body: 'Accept what looks right, check what does not, and see your spending broken down.',
    icon: <ChartIcon className="h-5 w-5" />,
  },
]

const FEATURES: Array<{ title: string; body: string; icon: ReactNode; tone: string }> = [
  {
    title: 'Matched payments',
    body: 'Exact matches with the UPI reference and amount shown on both sides.',
    icon: <CheckCircleIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-teal-tint text-hisaab-teal',
  },
  {
    title: 'Items to check',
    body: 'Fee-adjusted or ambiguous matches that need your yes or no — never forced.',
    icon: <EyeIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-amber-bg text-hisaab-amber',
  },
  {
    title: 'Open items, explained',
    body: 'Every unmatched row gets a plain reason: failed, pending, or another account.',
    icon: <HelpIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-fee-bg text-hisaab-fee',
  },
  {
    title: 'Hidden bank charges',
    body: 'SMS alerts, balance penalties, card fees — with 18% GST worked out for you.',
    icon: <ReceiptIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-fee-bg text-hisaab-fee',
  },
  {
    title: 'Spending categories',
    body: 'Food, shopping, transport and more — a chart you can actually read.',
    icon: <ChartIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-teal-tint text-hisaab-teal',
  },
  {
    title: 'Evidence everywhere',
    body: 'Tap any result to see the original statement line and the rule behind it.',
    icon: <SearchIcon className="h-5 w-5" />,
    tone: 'bg-hisaab-teal-tint text-hisaab-teal',
  },
]

function PreviewCard() {
  return (
    <div
      className="rounded-card border border-hisaab-border bg-white p-5 shadow-card"
      aria-label="Illustrative preview of reconciliation results"
    >
      <div className="flex items-center justify-between border-b border-hisaab-border pb-3">
        <span className="text-sm font-semibold text-hisaab-ink">Reconciliation results</span>
        <span className="text-xs tabular-nums text-hisaab-muted">Nov 2026</span>
      </div>

      <div className="flex flex-wrap gap-2 pt-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-hisaab-teal-tint px-2.5 py-1 text-xs font-semibold text-hisaab-teal-dark">
          <CheckCircleIcon className="h-3.5 w-3.5" /> Matched 112
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-hisaab-amber-bg px-2.5 py-1 text-xs font-semibold text-hisaab-amber">
          <EyeIcon className="h-3.5 w-3.5" /> Check 3
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-hisaab-fee-bg px-2.5 py-1 text-xs font-semibold text-hisaab-fee">
          <ReceiptIcon className="h-3.5 w-3.5" /> Charges 1
        </span>
      </div>

      <div className="mt-4 rounded-control border border-hisaab-border bg-hisaab-teal-tint/40 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-hisaab-ink">UPI–AMRIT MEDICARE–…</p>
            <p className="mt-0.5 text-xs text-hisaab-muted">Bank · 12 Nov · UPI</p>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-hisaab-ink">−₹250.00 Paid</span>
        </div>
        <div className="mt-2.5 flex items-start justify-between gap-3 border-t border-hisaab-border/70 pt-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-hisaab-ink">AMRIT MEDICARE PVT LTD</p>
            <p className="mt-0.5 text-xs text-hisaab-muted">Google Pay · 12 Nov · ref 6327…8395</p>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-hisaab-ink">−₹250.00 Paid</span>
        </div>
        <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-hisaab-teal-dark">
          <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" /> Same UPI reference · same amount · rule M1
        </p>
      </div>

      <div className="mt-3 rounded-control border border-hisaab-border bg-hisaab-amber-bg/50 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-hisaab-ink">UPI–SALON NINETY…–…</p>
            <p className="mt-0.5 text-xs text-hisaab-muted">Bank · 14 Nov · no match in Google Pay</p>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-hisaab-ink">−₹959.00 Paid</span>
        </div>
        <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-hisaab-amber">
          <HelpIcon className="h-3.5 w-3.5 shrink-0" /> Not matched · may be from another UPI app
        </p>
      </div>

      <div className="mt-3 rounded-control border border-hisaab-border bg-hisaab-fee-bg/60 p-3">
        <div className="flex items-start justify-between gap-3">
          <p className="truncate text-sm font-medium text-hisaab-ink">SMS ALERT CHRG</p>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-hisaab-ink">−₹59.00 Paid</span>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-hisaab-fee">
          <ReceiptIcon className="h-3.5 w-3.5 shrink-0" /> Bank charge · rule F01 · GST expected ₹10.62
        </p>
      </div>

      <p className="mt-4 text-center text-[11px] text-hisaab-muted">Illustrative preview · synthetic example</p>
    </div>
  )
}

export default function LandingPage({ onStartPrivate, apiError, loading }: LandingPageProps) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
      {/* Hero */}
      <section className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-hisaab-teal-tint px-3 py-1 text-xs font-semibold text-hisaab-teal-dark">
            <span className="h-1.5 w-1.5 rounded-full bg-hisaab-teal" aria-hidden="true" />
            Bank vs UPI reconciliation, done honestly
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-hisaab-ink sm:text-4xl">
            Your bank and UPI statements, matched.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-hisaab-muted sm:text-lg">
            Upload your HDFC statement and your Google Pay statement. Hisaab finds every match,
            explains every difference, and surfaces hidden bank charges — with the evidence behind
            each result.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={loading}
              onClick={onStartPrivate}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-hisaab-teal px-6 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
            >
              {loading ? 'Starting…' : 'Analyze privately'}
              {!loading && <ArrowRightIcon className="h-4 w-4" />}
            </button>
            <a
              href="#how-it-works"
              className="inline-flex h-12 items-center justify-center rounded-control border border-hisaab-border bg-white px-6 text-sm font-semibold text-hisaab-ink transition-colors duration-150 hover:border-hisaab-teal/50 hover:text-hisaab-teal-dark"
            >
              See how it works
            </a>
          </div>
          <ul className="mt-7 flex flex-col gap-2.5 text-sm text-hisaab-muted sm:flex-row sm:flex-wrap sm:gap-x-6">
            <li className="flex items-center gap-2">
              <ShieldIcon className="h-4 w-4 shrink-0 text-hisaab-teal" /> No bank login, PIN, or OTP
            </li>
            <li className="flex items-center gap-2">
              <FileOffIcon className="h-4 w-4 shrink-0 text-hisaab-teal" /> File never stored
            </li>
            <li className="flex items-center gap-2">
              <SearchIcon className="h-4 w-4 shrink-0 text-hisaab-teal" /> Evidence on every match
            </li>
          </ul>
          {apiError && (
            <div role="alert" className="mt-5 rounded-card bg-hisaab-problem-bg p-3 text-sm text-hisaab-problem">
              {apiError}
            </div>
          )}
        </div>

        <PreviewCard />
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mt-20 scroll-mt-24">
        <h2 className="text-xl font-bold tracking-tight text-hisaab-ink sm:text-2xl">How it works</h2>
        <p className="mt-1 text-sm text-hisaab-muted">Three steps. About five minutes.</p>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-card border border-hisaab-border bg-white p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hisaab-teal-tint text-sm font-bold text-hisaab-teal-dark">
                  {index + 1}
                </span>
                <span className="flex h-8 w-8 items-center justify-center text-hisaab-teal">{step.icon}</span>
              </div>
              <h3 className="mt-4 text-sm font-bold text-hisaab-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-hisaab-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* What you get */}
      <section className="mt-20">
        <h2 className="text-xl font-bold tracking-tight text-hisaab-ink sm:text-2xl">What you get</h2>
        <div className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="flex items-start gap-4">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-control ${feature.tone}`}
              >
                {feature.icon}
              </span>
              <div>
                <h3 className="text-sm font-bold text-hisaab-ink">{feature.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-hisaab-muted">{feature.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA + contact */}
      <section className="mt-20 rounded-card border border-hisaab-border bg-white p-8 sm:p-10">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-hisaab-ink">
              Ready to see where your money went?
            </h2>
            <p className="mt-1 text-sm text-hisaab-muted">
              No signup. No bank login. Your file is never stored.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onStartPrivate}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-control bg-hisaab-teal px-6 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
          >
            {loading ? 'Starting…' : 'Analyze privately'}
            {!loading && <ArrowRightIcon className="h-4 w-4" />}
          </button>
        </div>
        <div className="mt-8 border-t border-hisaab-border pt-6">
          <h3 className="text-sm font-semibold text-hisaab-ink">Questions or feedback?</h3>
          <p className="mt-1 text-sm text-hisaab-muted">
            Found a bug or want a feature?{' '}
            <a
              href="https://github.com/gsraj0301/upi-first-analyzer/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-hisaab-teal-dark underline underline-offset-2 transition-colors duration-150 hover:text-hisaab-teal"
            >
              Open an issue on GitHub
            </a>
            .
          </p>
          <p className="mt-3 text-xs text-hisaab-muted">Made by Raj Gv</p>
        </div>
      </section>
    </div>
  )
}
