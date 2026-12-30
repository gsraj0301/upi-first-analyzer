import { Alert } from './ui'
import {
  GITHUB_ISSUES,
  TRUST_LINK_CLASS,
  TrustLayout,
  TrustSection,
} from './TrustLayout'

type TermsViewProps = {
  onBack: () => void
}

const TOC = [
  { id: 'what-hisaab-does', label: 'What Hisaab does' },
  { id: 'what-you-agree-to', label: 'What you agree to' },
  { id: 'results-are-informational', label: 'Results are informational' },
  { id: 'your-data', label: 'Your data' },
  { id: 'availability', label: 'Availability' },
  { id: 'contact', label: 'Contact' },
]

export default function TermsView({ onBack }: TermsViewProps) {
  return (
    <TrustLayout
      eyebrow="Trust"
      title="Terms of use"
      meta="Version 2026-12-27 · Plain-language summary · Not legal advice"
      toc={TOC}
      onBack={onBack}
      backLabel="Back"
      footnote="Made by Raj G man · Hisaab (हिसाब)"
    >
      <Alert tone="warning" title="Informational only">
        Hisaab is a reconciliation aid, not financial, legal or tax advice. Always verify important
        figures against your own records before acting on them.
      </Alert>

      <TrustSection id="what-hisaab-does" title="1 · What Hisaab does">
        <p>
          Hisaab reads the bank and UPI statements you upload and reconciles them for you. It shows
          matched payments, items that need your check, detected bank charges and spending
          categories — with the evidence behind every result. It works today with HDFC bank
          statements and Google Pay reports.
        </p>
      </TrustSection>

      <TrustSection id="what-you-agree-to" title="2 · What you agree to">
        <p>
          Upload only statements you own or are authorised to use. Do not upload other people&apos;s
          financial data. You are responsible for the accuracy of the files you provide.
        </p>
      </TrustSection>

      <TrustSection id="results-are-informational" title="3 · Results are informational">
        <p>
          Hisaab is a reconciliation aid, not financial, legal or tax advice. Rules and explanations
          are shown so you can check them against the original line. Always verify important
          figures against your own records before acting on them.
        </p>
      </TrustSection>

      <TrustSection id="your-data" title="4 · Your data">
        <p>
          Your uploaded file is processed in memory and never stored. Only derived rows and results
          are kept, for your session or account retention period. You can delete a document or
          everything at any time from the Privacy centre. See the Privacy notice for full details.
        </p>
      </TrustSection>

      <TrustSection id="availability" title="5 · Availability">
        <p>
          Hisaab is provided as-is on a free prototype stack. It may change, pause or disappear
          without notice. Do not rely on it as your only record.
        </p>
      </TrustSection>

      <TrustSection id="contact" title="6 · Contact">
        <p>
          Questions about these terms? Use the{' '}
          <a
            href={GITHUB_ISSUES}
            target="_blank"
            rel="noopener noreferrer"
            className={TRUST_LINK_CLASS}
          >
            GitHub issue tracker
          </a>
          . Please do not post personal financial details in a public issue.
        </p>
      </TrustSection>
    </TrustLayout>
  )
}
