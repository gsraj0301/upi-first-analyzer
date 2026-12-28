type TermsViewProps = {
  onBack: () => void
}

import { Alert } from './ui'

const TERMS_SECTIONS = [
  {
    title: '1 · What Hisaab does',
    body: 'Hisaab reads the bank and UPI statements you upload and reconciles them for you. It shows matched payments, items that need your check, detected bank charges, and spending categories — with the evidence behind every result.',
  },
  {
    title: '2 · What you agree to',
    body: "Upload only statements you own or are authorised to use. Do not upload other people's financial data. You are responsible for the accuracy of the files you provide.",
  },
  {
    title: '3 · Results are informational',
    body: 'Hisaab is a reconciliation aid, not financial, legal, or tax advice. Always verify important figures against your own records before acting on them.',
  },
  {
    title: '4 · Your data',
    body: 'Your uploaded file is processed in memory and never stored. Only derived rows are kept, for your session lifetime. You can delete everything at any time from the Privacy centre. See the Privacy notice for full details.',
  },
  {
    title: '5 · Availability',
    body: 'Hisaab is provided as-is, on a free prototype stack. It may change, pause, or disappear without notice. Do not rely on it as your only record.',
  },
  {
    title: '6 · Contact',
    body: 'Questions about these terms? Reach out via the contact details on the home page.',
  },
]

export default function TermsView({ onBack }: TermsViewProps) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1 rounded-control text-sm font-semibold text-hisaab-teal-dark transition-colors duration-150 hover:underline"
      >
        ← Back
      </button>

      <h1 className="text-2xl font-bold tracking-tight text-hisaab-ink">Terms of use</h1>
      <p className="mt-1 text-sm text-hisaab-muted">
        Version 2026-12-27 · Plain-language summary · Not legal advice
      </p>

      <Alert tone="warning" title="Informational only">
        Hisaab is a reconciliation aid, not financial, legal, or tax advice. Always verify important
        figures against your own records before acting on them.
      </Alert>

      <div className="mt-8 space-y-4">
        {TERMS_SECTIONS.map((section) => (
          <section key={section.title} className="rounded-card border border-hisaab-border bg-white p-5">
            <h2 className="text-sm font-semibold text-hisaab-ink">{section.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-hisaab-muted">{section.body}</p>
          </section>
        ))}
      </div>

      <p className="mt-8 text-xs text-hisaab-muted">Made by Raj Gv · Hisaab (हिसाब)</p>
    </div>
  )
}
