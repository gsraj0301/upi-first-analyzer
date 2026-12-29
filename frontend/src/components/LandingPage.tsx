import type { ReactNode } from 'react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BankIcon,
  ChartIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  DashedCircleIcon,
  EyeIcon,
  FileOffIcon,
  PhoneIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  TagIcon,
  UploadIcon,
} from './Icons'
import { PrivacyReceipt } from './PrivacyReceipt'
import { Alert, Button, Dialog, Spinner } from './ui'

type LandingPageProps = {
  onStartPrivate: () => void
  apiError: string | null
  loading: boolean
  sampleBusy: boolean
  onLoadSample: () => Promise<boolean>
}

const STEPS: Array<{ title: string; body: string; icon: ReactNode }> = [
  {
    title: 'Upload',
    body: 'Add your bank statement and your UPI app statement. Bank files can be Excel, CSV or PDF; Google Pay reports can be PDF, CSV or JSON.',
    icon: <UploadIcon className="h-5 w-5" />,
  },
  {
    title: 'Check',
    body: 'Look over the rows we read. Fix anything we got wrong, or skip a row that is not a payment. Nothing is guessed.',
    icon: <SearchIcon className="h-5 w-5" />,
  },
  {
    title: 'See',
    body: 'See what matched, what did not, and why — with the original line from your statement as proof.',
    icon: <CheckCircleIcon className="h-5 w-5" />,
  },
]

const SCOPE_ITEMS: Array<{ title: string; body: string; icon: ReactNode; tone: string }> = [
  {
    title: 'Works today',
    body: 'HDFC bank statements and Google Pay reports. More banks and UPI apps are coming later.',
    icon: <CheckCircleIcon className="h-5 w-5" />,
    tone: 'bg-matched-soft text-matched',
  },
  {
    title: 'Coming later',
    body: 'More statement formats and more banks and apps. Each one is tested before it is listed here.',
    icon: <DashedCircleIcon className="h-5 w-5" />,
    tone: 'bg-review-soft text-review-ink',
  },
  {
    title: 'Not part of Hisaab',
    body: 'No bank login, no PIN or OTP, and no AI reading your statements in this version. Every match follows a rule you can inspect.',
    icon: <FileOffIcon className="h-5 w-5" />,
    tone: 'bg-fee-soft text-fee-ink',
  },
]

const FAQS: Array<{ question: string; answer: ReactNode }> = [
  {
    question: 'Is it safe?',
    answer: (
      <>
        Hisaab never connects to your bank. You upload statement files, they are read in memory, and
        the original file is never stored. Only the rows needed to check your payments are kept in
        your session, and you can delete them whenever you like.
      </>
    ),
  },
  {
    question: 'Do you ever see my PIN or OTP?',
    answer: (
      <>
        No. Hisaab never asks for a bank login, PIN, OTP or card details. If a PDF is locked, the
        password you type is used only to open that file in memory and is never stored.
      </>
    ),
  },
  {
    question: 'Which banks work?',
    answer: (
      <>
        Today Hisaab works with HDFC bank statements and Google Pay reports. More banks and UPI
        apps are coming later — we would rather list fewer and have them tested than claim every
        bank works.
      </>
    ),
  },
  {
    question: 'How long is my data kept?',
    answer: (
      <>
        A private session lasts 24 hours from when it starts. After it expires, the data is
        cleared the next time Hisaab receives a request, or sooner when you end the session. There
        is no scheduled background purge in this version. Deleting everything is always one step
        in the Privacy centre.
      </>
    ),
  },
  {
    question: 'Can I delete everything?',
    answer: (
      <>
        Yes. Delete a single document or all your data from the Privacy centre. Deleting removes
        the document, its rows and any results built from it. On account deletion, all financial
        data is removed; only a minimal record that a deletion happened is kept, without amounts,
        names or email.
      </>
    ),
  },
  {
    question: 'Does AI read my statements?',
    answer: (
      <>
        No. Reconciliation in this version is deterministic and rule-based. No large language models
        and no third-party AI see your rows, narrations or amounts.
      </>
    ),
  },
]

function TallyVisual() {
  return (
    <div
      className="relative mx-auto w-full max-w-lg"
      role="img"
      aria-label="A bank statement line and a Google Pay line for ₹2,500, sliding together and matched with a check mark."
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
        <div className="tally-left rounded-card border border-line bg-white p-3 shadow-card sm:p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand">
            <BankIcon className="h-3.5 w-3.5" />
            Bank
          </div>
          <p className="mt-2 text-xs text-ink-muted">12 Nov · UPI</p>
          <p className="mt-1 break-words text-sm font-semibold text-ink">Amrit Medicare</p>
          <p className="mt-2 text-base font-semibold tabular-nums text-ink sm:text-lg">Paid ₹2,500</p>
          <p className="mt-1 hidden text-xs text-ink-muted sm:block">Ref 6327…8395</p>
        </div>

        <div className="relative flex h-10 w-10 items-center justify-center">
          <span
            className="absolute left-1/2 top-1/2 block h-0.5 w-20 -translate-x-1/2 -translate-y-1/2 sm:w-24"
            aria-hidden="true"
          >
            <span className="tally-connector block h-full w-full bg-matched/50" />
          </span>
          <span className="tally-check relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 border-matched bg-white text-matched shadow-card">
            <CheckCircleIcon className="h-6 w-6" />
          </span>
        </div>

        <div className="tally-right rounded-card border border-line bg-white p-3 shadow-card sm:p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand">
            <PhoneIcon className="h-3.5 w-3.5" />
            UPI
          </div>
          <p className="mt-2 text-xs text-ink-muted">12 Nov · Google Pay</p>
          <p className="mt-1 break-words text-sm font-semibold text-ink">Amrit Medicare</p>
          <p className="mt-2 text-base font-semibold tabular-nums text-ink sm:text-lg">Paid ₹2,500</p>
          <p className="mt-1 hidden text-xs text-ink-muted sm:block">Ref 6327…8395</p>
        </div>
      </div>

      <p className="tally-caption mt-6 text-center font-display text-2xl font-semibold text-brand-deep sm:text-3xl">
        Hisaab barabar.
      </p>
    </div>
  )
}

function FeatureVisual({ kind }: { kind: 'matched' | 'review' | 'fee' | 'spend' }) {
  if (kind === 'matched') {
    return (
      <div className="space-y-2" aria-hidden="true">
        <div className="flex items-center justify-between gap-2 rounded-control border border-matched/20 bg-white px-2.5 py-2">
          <span className="truncate text-xs font-medium text-ink">Amrit Medicare</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">₹2,500</span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-control border border-matched/20 bg-white px-2.5 py-2">
          <span className="truncate text-xs font-medium text-ink">Swiggy</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">₹420</span>
        </div>
        <p className="flex items-center gap-1.5 text-xs font-semibold text-matched">
          <CheckCircleIcon className="h-3.5 w-3.5" />
          Matched · same reference and amount
        </p>
      </div>
    )
  }

  if (kind === 'review') {
    return (
      <div aria-hidden="true">
        <div className="rounded-control border border-review/30 bg-white px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-ink">Salon Ninety</span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">₹959</span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">Google Pay says failed. Bank statement agrees.</p>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-review-ink">
          <DashedCircleIcon className="h-3.5 w-3.5" />
          Failed in the app — not a missing payment
        </p>
      </div>
    )
  }

  if (kind === 'fee') {
    return (
      <div aria-hidden="true">
        <div className="flex items-center justify-between gap-2 rounded-control border border-fee/20 bg-white px-2.5 py-2">
          <span className="text-xs font-medium text-ink">SMS alert charge</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">₹59</span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-fee-ink">
          <TagIcon className="h-3.5 w-3.5" />
          Bank charge · expected GST ₹10.62
        </p>
      </div>
    )
  }

  const bars = [
    { label: 'Food', width: '72%', widthClass: 'w-[72%]' },
    { label: 'Bills', width: '48%', widthClass: 'w-[48%]' },
    { label: 'Transport', width: '30%', widthClass: 'w-[30%]' },
  ]
  return (
    <div className="space-y-2" aria-hidden="true">
      {bars.map((bar) => (
        <div key={bar.label}>
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>{bar.label}</span>
            <span className="tabular-nums">{bar.width}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-white">
            <div className={`h-2 rounded-full bg-brand ${bar.widthClass}`} />
          </div>
        </div>
      ))}
      <p className="text-xs font-semibold text-ink-muted">Spending by category</p>
    </div>
  )
}

const FEATURES: Array<{
  title: string
  body: string
  icon: ReactNode
  kind: 'matched' | 'review' | 'fee' | 'spend'
  tone: string
}> = [
  {
    title: 'Matched',
    body: 'Every payment paired across your bank statement and Google Pay, with the reference and amount shown on both sides.',
    icon: <CheckCircleIcon className="h-5 w-5" />,
    kind: 'matched',
    tone: 'bg-matched-soft text-matched',
  },
  {
    title: 'Needs a look',
    body: 'Unmatched items explained in plain words — failed in the app, still pending, paid from another account, or not in the statement.',
    icon: <DashedCircleIcon className="h-5 w-5" />,
    kind: 'review',
    tone: 'bg-review-soft text-review-ink',
  },
  {
    title: 'Bank charges',
    body: 'SMS alert charges, minimum-balance penalties and card fees found in your statement, with the expected GST worked out.',
    icon: <TagIcon className="h-5 w-5" />,
    kind: 'fee',
    tone: 'bg-fee-soft text-fee-ink',
  },
  {
    title: 'Where your money goes',
    body: 'A calm breakdown of spending by category, with a data table underneath so every number is easy to check.',
    icon: <ChartIcon className="h-5 w-5" />,
    kind: 'spend',
    tone: 'bg-brand-soft text-brand-deep',
  },
]

export default function LandingPage({
  onStartPrivate,
  apiError,
  loading,
  sampleBusy,
  onLoadSample,
}: LandingPageProps) {
  const [sampleDialogOpen, setSampleDialogOpen] = useState(false)
  const [sampleRunning, setSampleRunning] = useState(false)

  const handleSample = async () => {
    setSampleRunning(true)
    try {
      const ok = await onLoadSample()
      if (ok) setSampleDialogOpen(false)
    } finally {
      setSampleRunning(false)
    }
  }

  return (
    <div className="overflow-hidden">
      {/* 1. Hero */}
      <section className="relative border-b border-line">
        <div className="pointer-events-none absolute inset-0 bg-ruled-paper opacity-70" aria-hidden="true" />
        <div className="relative mx-auto max-w-page px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1.04fr_0.96fr]">
            <div className="border-l border-danger/25 pl-5 sm:pl-8">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
                Bank and UPI statements, explained honestly
              </p>
              <h1 className="mt-4 max-w-2xl font-display text-4xl font-semibold leading-[1.08] text-ink sm:text-6xl">
                Your bank and UPI statements, finally in agreement.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
                Upload both. Hisaab matches every rupee, finds hidden bank charges, and explains
                anything that doesn&apos;t add up.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  loading={loading}
                  disabled={loading}
                  onClick={onStartPrivate}
                  className="w-full sm:w-auto"
                >
                  {loading ? 'Starting private session…' : 'Check my statements privately'}
                </Button>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-control border border-line bg-white px-6 text-base font-semibold text-ink transition-colors duration-150 hover:border-brand/50 hover:text-brand-deep sm:w-auto"
                >
                  See how it works
                </a>
              </div>

              <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
                <ShieldIcon className="h-4 w-4 shrink-0 text-brand" />
                No bank login. No OTP. Your original file is never stored.
              </p>

              {apiError && (
                <Alert tone="danger" title="We couldn't start a session" className="mt-5">
                  {apiError}
                </Alert>
              )}
            </div>

            <TallyVisual />
          </div>
        </div>
      </section>

      {/* 2. The problem */}
      <section className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">The gap</p>
            <h2 className="mt-3 max-w-2xl font-display text-3xl font-semibold leading-tight text-brand-deep sm:text-4xl">
              GPay says ₹10,000. Your bank says ₹9,882. Where did ₹118 go?
            </h2>
          </div>
          <div className="max-w-xl">
            <p className="text-base leading-relaxed text-ink-muted">
              UPI settles late, fees and GST are deducted, refunds and failed payments leave gaps,
              and nobody explains any of it. Hisaab reads both statements and shows you exactly what
              happened to every rupee — including the charges you might not have noticed.
            </p>
          </div>
        </div>
      </section>

      {/* 3. How it works */}
      <section id="how-it-works" className="scroll-mt-24 border-y border-line bg-surface">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">How it works</p>
          <h2 className="mt-3 font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
            Three steps. About five minutes.
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-card border border-line bg-paper p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">
                    {index + 1}
                  </span>
                  <span className="flex h-10 w-10 items-center justify-center rounded-chip bg-white text-brand">
                    {step.icon}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-xl font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. What you get */}
      <section className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">What you get</p>
        <h2 className="mt-3 max-w-2xl font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
          A clear answer for every payment.
        </h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="flex flex-col rounded-card border border-line bg-white p-5">
              <div className="min-h-[132px] rounded-card border border-line bg-paper p-3">
                <FeatureVisual kind={feature.kind} />
              </div>
              <span className={`mt-4 flex h-9 w-9 items-center justify-center rounded-chip ${feature.tone}`}>
                {feature.icon}
              </span>
              <h3 className="mt-3 font-display text-xl font-semibold text-ink">{feature.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Try it with sample data */}
      <section id="sample-data" className="scroll-mt-24 border-y border-line bg-surface">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <div className="grid items-center gap-8 rounded-sheet border border-line bg-paper p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">No files needed</p>
              <h2 className="mt-3 font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
                Try it with sample data.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-muted">
                Load a synthetic HDFC statement and Google Pay report — made-up amounts, an exact
                match, a payment matched after a bank fee, and a bank charge finding with GST. It
                runs through the same upload and privacy flow as your own files, and contains no
                real data.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={sampleBusy || sampleRunning}
                  onClick={() => setSampleDialogOpen(true)}
                  className="w-full sm:w-auto"
                >
                  {sampleBusy || sampleRunning ? 'Loading sample…' : 'Try it with sample data'}
                </Button>
                <p className="text-xs leading-relaxed text-ink-muted">
                  Starts a private session. Synthetic files only.
                </p>
              </div>
            </div>
            <div className="hidden w-56 shrink-0 rounded-card border border-line bg-white p-4 lg:block" aria-hidden="true">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Sample pair</p>
              <div className="mt-3 flex items-center gap-2.5 rounded-control border border-line bg-paper px-3 py-2.5">
                <BankIcon className="h-4 w-4 shrink-0 text-brand" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">sample-bank.xlsx</p>
                  <p className="text-xs text-ink-muted">HDFC · 5 KB</p>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2.5 rounded-control border border-line bg-paper px-3 py-2.5">
                <PhoneIcon className="h-4 w-4 shrink-0 text-brand" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">sample-upi.pdf</p>
                  <p className="text-xs text-ink-muted">Google Pay · 23 KB</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-ink-muted">Synthetic example · not a real statement</p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. What we store, and what we don't */}
      <section id="privacy" className="scroll-mt-24 mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,340px)_1fr] lg:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Privacy</p>
            <h2 className="mt-3 font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
              What we store, and what we don&apos;t.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-muted">
              You should not have to trust a badge. Here is exactly what happens to your file.
            </p>
            <PrivacyReceipt
              rows={[
                { label: 'Rows read', value: '123' },
                { label: 'Rows kept', value: '123' },
                { label: 'Original file', value: 'never stored ✓' },
                { label: 'Account shown as', value: '••••7679' },
                { label: 'Data expires', value: '24h after session starts' },
              ]}
              note="Sample receipt. A real session shows values from your live session."
            >
              <p className="mt-3 text-center font-sans text-xs font-semibold text-brand-deep">
                Delete controls live in your Privacy centre.
              </p>
            </PrivacyReceipt>
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              Expiry is enforced on your next request; there is no scheduled background purge in
              this version.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-card border border-line bg-white p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-chip bg-brand-soft text-brand-deep">
                <EyeIcon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-display text-xl font-semibold text-ink">We read</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                The statement files you choose to upload, only to match rows and explain differences.
              </p>
            </div>
            <div className="rounded-card border border-line bg-white p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-chip bg-matched-soft text-matched">
                <ShieldIcon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-display text-xl font-semibold text-ink">We keep</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                Derived rows, matches and categories for your session. Account numbers are stored only
                as masked last-4.
              </p>
            </div>
            <div className="rounded-card border border-line bg-white p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-chip bg-review-soft text-review-ink">
                <ReceiptIcon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-display text-xl font-semibold text-ink">We delete</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                Everything when you press delete. A private session lasts 24 hours, then expired
                data is cleared on your next request or when you end the session.
              </p>
            </div>
            <div className="rounded-card border border-line bg-white p-5 sm:col-span-3">
              <p className="text-sm leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">Never stored:</span> your original file, bank
                login details, PINs, OTPs, full account numbers, or third-party trackers. Read the{' '}
                <Link
                  to="/privacy"
                  className="font-semibold text-brand-deep underline underline-offset-2 hover:text-brand"
                >
                  privacy notice
                </Link>{' '}
                for the full detail.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Honest scope */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Honest scope</p>
            <h2 className="mt-3 font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
              Works today with HDFC bank statements and Google Pay.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-muted">
              More banks and apps are coming. We will add them only once they are tested — and we
              will never pretend every bank works.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {SCOPE_ITEMS.map((item) => (
              <div key={item.title} className="rounded-card border border-line bg-paper p-5">
                <span className={`flex h-9 w-9 items-center justify-center rounded-chip ${item.tone}`}>
                  {item.icon}
                </span>
                <h3 className="mt-3 font-display text-xl font-semibold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. FAQ */}
      <section id="faq" className="scroll-mt-24 mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Questions</p>
          <h2 className="mt-3 font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
            Straight answers.
          </h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group rounded-card border border-line bg-white">
                <summary className="flex min-h-[56px] cursor-pointer items-center justify-between gap-4 rounded-card px-5 py-4 text-left text-base font-semibold text-ink">
                  {faq.question}
                  <ChevronDownIcon className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <div className="border-t border-line px-5 pb-5 pt-4 text-sm leading-relaxed text-ink-muted">
                  {faq.answer}
                </div>
              </details>
            ))}
          </div>
          <p className="mt-6 text-sm text-ink-muted">
            Something still unclear?{' '}
            <a
              href="https://github.com/gsraj0301/upi-first-analyzer/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-deep underline underline-offset-2 hover:text-brand"
            >
              Open an issue on GitHub
            </a>
            .
          </p>
        </div>
      </section>

      <Dialog
        open={sampleDialogOpen}
        onClose={() => {
          if (!sampleRunning) setSampleDialogOpen(false)
        }}
        title="Load sample statements?"
        description={
          <>
            <p>
              This loads two synthetic example files — an HDFC bank statement and a Google Pay
              report — through the normal upload flow. They contain made-up data only. If you
              don&apos;t have a session yet, a private session starts first.
            </p>
            <p>
              By continuing, you agree to the{' '}
              <Link
                to="/privacy"
                className="font-semibold text-brand-deep underline underline-offset-2 hover:text-brand"
              >
                privacy notice (version 2026-12-27)
              </Link>{' '}
              so Hisaab can process these synthetic files for this demo.
            </p>
          </>
        }
      >
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            disabled={sampleRunning}
            onClick={() => setSampleDialogOpen(false)}
          >
            Cancel
          </Button>
          <Button onClick={handleSample} disabled={sampleRunning}>
            {sampleRunning ? (
              <>
                <Spinner size="sm" />
                Loading sample…
              </>
            ) : (
              'Load sample statements'
            )}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
