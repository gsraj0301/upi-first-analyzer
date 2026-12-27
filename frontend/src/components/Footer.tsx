import { LogoMark } from './Icons'

type FooterProps = {
  onNavigate: (view: string) => void
}

const FOOTER_LINKS = [
  { view: 'privacy-notice', label: 'Privacy notice' },
  { view: 'security', label: 'Security' },
  { view: 'terms', label: 'Terms' },
]

export default function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="mt-auto border-t border-hisaab-border bg-white/70">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-8 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <div className="flex items-center gap-2">
              <LogoMark className="h-5 w-5 text-hisaab-teal" checkColor="#FFFFFF" />
              <span className="font-bold tracking-tight text-hisaab-ink">Hisaab</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-hisaab-muted">
              Your bank and UPI statements, matched. Read in memory, never stored.
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="flex flex-col gap-2">
              {FOOTER_LINKS.map((link) => (
                <li key={link.view}>
                  <button
                    type="button"
                    onClick={() => onNavigate(link.view)}
                    className="rounded-control text-sm text-hisaab-muted transition-colors duration-150 hover:text-hisaab-teal-dark"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="text-sm">
            <p className="font-semibold text-hisaab-ink">Made by Raj Gv</p>
            <p className="mt-1 text-hisaab-muted">© {new Date().getFullYear()} Hisaab</p>
          </div>
        </div>
      </div>
    </footer>
  )
}
