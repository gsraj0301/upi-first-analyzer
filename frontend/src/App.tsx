import { useEffect, useState } from 'react'
import { getHealth, type HealthResponse } from './lib/api'

type HealthState =
  | { status: 'loading' }
  | { status: 'ok'; data: HealthResponse }
  | { status: 'unavailable' }

const trustPoints = [
  'No bank login, PIN or OTP',
  'Raw files are never stored',
  'Every result shows its evidence',
]

const steps = [
  {
    title: '1. Upload both statements',
    body: 'HDFC bank statement and Google Pay statement for the same month.',
  },
  {
    title: '2. Review flagged rows',
    body: 'We show what was extracted and ask you to fix anything unclear.',
  },
  {
    title: '3. See every match explained',
    body: 'Exact matches, likely matches, open items and hidden charges — each with its rule and evidence.',
  },
]

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    getHealth()
      .then((data) => {
        if (active) setHealth({ status: 'ok', data })
      })
      .catch(() => {
        if (active) setHealth({ status: 'unavailable' })
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-16">
        <header className="flex flex-col gap-4">
          <span className="w-fit rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            Working title · Phase 0 scaffold
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
            Reconcile your bank statement with your UPI app.
          </h1>
          <p className="max-w-xl text-base text-slate-600 sm:text-lg">
            Upload two files. Get every difference explained in plain language, with the original
            line and the rule behind it. No bank login, no OTP.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white opacity-50"
              title="Available in Phase 2"
            >
              Analyze privately (Phase 2)
            </button>
            <a
              href="/api/health"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              API health
            </a>
          </div>
        </header>

        <section aria-label="Trust promises" className="grid gap-3 sm:grid-cols-3">
          {trustPoints.map((item) => (
            <p
              key={item}
              className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium"
            >
              {item}
            </p>
          ))}
        </section>

        <section aria-label="How it works" className="grid gap-4 sm:grid-cols-3">
          {steps.map((step) => (
            <article key={step.title} className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold">{step.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{step.body}</p>
            </article>
          ))}
        </section>

        <footer className="text-xs text-slate-500" role="status">
          {health.status === 'loading' && 'Checking API…'}
          {health.status === 'ok' &&
            `API ${health.data.status} · v${health.data.version} · ruleset ${health.data.ruleset_version}`}
          {health.status === 'unavailable' &&
            'API not reachable (start the backend with uvicorn).'}
        </footer>
      </div>
    </main>
  )
}
