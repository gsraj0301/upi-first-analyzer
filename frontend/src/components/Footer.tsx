export default function Footer() {
  return (
    <footer className="border-t border-hisaab-border bg-hisaab-paper mt-auto">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-hisaab-teal"></span>
            <span className="font-bold text-hisaab-ink text-sm">Hisaab</span>
          </div>
          <nav className="flex flex-wrap items-center gap-4 text-xs text-hisaab-muted">
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-hisaab-teal transition"
            >
              Privacy
            </a>
            <a
              href="/security"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-hisaab-teal transition"
            >
              Security
            </a>
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-hisaab-teal transition"
            >
              Terms
            </a>
          </nav>
          <p className="text-xs text-hisaab-muted">
            Made by Raj Gv
          </p>
        </div>
        <p className="mt-6 text-[10px] text-hisaab-muted">
          Hisaab helps individuals reconcile bank and UPI statements. Raw uploaded files are never
          stored. No bank login, PIN, or OTP.
        </p>
      </div>
    </footer>
  )
}
