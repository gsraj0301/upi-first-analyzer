import { useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { ApiError, uploadDocument, type UploadResponse } from '../lib/api'
import { BankIcon, FileIcon, PhoneIcon, UploadIcon } from './Icons'

type UploadViewProps = {
  csrf: string
  consentVersion: string
  onUploaded: (response: UploadResponse) => void
  onNavigate: (view: string) => void
}

const ALLOWED_UPLOAD_EXT: Record<string, string> = {
  bank_statement: '.xls .xlsx .csv .pdf',
  upi_report: '.json .csv .pdf',
}

type Kind = 'bank_statement' | 'upi_report'

export default function UploadView({ csrf, consentVersion, onUploaded, onNavigate }: UploadViewProps) {
  const [kind, setKind] = useState<Kind>('bank_statement')
  const [file, setFile] = useState<File | null>(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const isPdf = !!file && file.name.toLowerCase().endsWith('.pdf')

  const selectFile = (next: File | null) => {
    setFile(next)
    setPdfPassword('')
    setError(null)
  }

  const changeKind = (next: Kind) => {
    setKind(next)
    selectFile(null)
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragActive(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) selectFile(dropped)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!file || !consentAccepted || busy) return
    setBusy(true)
    setError(null)
    try {
      const response = await uploadDocument(file, kind, 'auto', consentVersion, csrf, pdfPassword || undefined)
      onUploaded(response)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed. Try again.')
      if (err instanceof ApiError && err.code.startsWith('pdf_password')) {
        requestAnimationFrame(() => document.getElementById('pdf-password')?.focus())
      }
    } finally {
      setBusy(false)
    }
  }

  const kindOptions: Array<{ value: Kind; label: string; hint: string; icon: React.ReactNode }> = [
    { value: 'bank_statement', label: 'Bank statement', hint: 'HDFC · Excel, CSV or PDF', icon: <BankIcon className="h-5 w-5" /> },
    { value: 'upi_report', label: 'UPI statement', hint: 'Google Pay · PDF, CSV or JSON', icon: <PhoneIcon className="h-5 w-5" /> },
  ]

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight text-hisaab-ink">Upload your statements</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-hisaab-muted">
        Two files from the same month: your bank statement and your Google Pay statement. Your file
        is read in memory and never stored.
      </p>

      {error && (
        <div role="alert" className="mt-6 rounded-card bg-hisaab-problem-bg p-3 text-sm text-hisaab-problem">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-8">
        {/* Step 1: what are you uploading */}
        <fieldset>
          <legend className="text-sm font-semibold text-hisaab-ink">1 · What are you uploading?</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Statement type">
            {kindOptions.map((option) => {
              const active = kind === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => changeKind(option.value)}
                  className={`flex items-start gap-3 rounded-card border p-4 text-left transition-colors duration-150 ${
                    active
                      ? 'border-hisaab-teal bg-hisaab-teal-tint/50 ring-1 ring-hisaab-teal'
                      : 'border-hisaab-border bg-white hover:border-hisaab-teal/50'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${active ? 'text-hisaab-teal' : 'text-hisaab-muted'}`}>
                    {option.icon}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-hisaab-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-hisaab-muted">{option.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        {/* Step 2: choose the file */}
        <fieldset className="mt-8">
          <legend className="text-sm font-semibold text-hisaab-ink">2 · Choose the file</legend>

          {file ? (
            <div className="mt-3 flex items-center gap-3 rounded-card border border-hisaab-border bg-white p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-hisaab-teal-tint text-hisaab-teal">
                <FileIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-hisaab-ink">{file.name}</p>
                <p className="mt-0.5 text-xs tabular-nums text-hisaab-muted">
                  {Math.max(1, Math.round(file.size / 1024))} KB · ready to upload
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectFile(null)
                  if (fileInputRef.current) fileInputRef.current.value = ''
                }}
                className="shrink-0 rounded-control px-2 py-1 text-sm font-semibold text-hisaab-problem transition-colors duration-150 hover:underline"
              >
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
              className={`mt-3 flex w-full flex-col items-center gap-2 rounded-card border-2 border-dashed px-6 py-12 text-center transition-colors duration-150 ${
                dragActive
                  ? 'border-hisaab-teal bg-hisaab-teal-tint/60'
                  : 'border-hisaab-border bg-white hover:border-hisaab-teal/60 hover:bg-hisaab-teal-tint/30'
              }`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-hisaab-teal-tint text-hisaab-teal">
                <UploadIcon className="h-6 w-6" />
              </span>
              <span className="text-sm font-semibold text-hisaab-ink">Drag &amp; drop your file here</span>
              <span className="text-xs text-hisaab-muted">or click to browse · up to 10 MB, 5,000 rows</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            tabIndex={-1}
            accept={ALLOWED_UPLOAD_EXT[kind]}
            onChange={(event) => selectFile(event.target.files?.[0] || null)}
            className="sr-only"
            aria-hidden="true"
          />
        </fieldset>

        {/* PDF password (only when a PDF is selected) */}
        {isPdf && (
          <div className="mt-6">
            <label htmlFor="pdf-password" className="block text-sm font-semibold text-hisaab-ink">
              PDF password <span className="font-normal text-hisaab-muted">(optional)</span>
            </label>
            <input
              id="pdf-password"
              type="password"
              value={pdfPassword}
              onChange={(event) => setPdfPassword(event.target.value)}
              placeholder="Leave blank unless your PDF is locked"
              autoComplete="off"
              className="mt-2 h-11 w-full rounded-control border border-hisaab-border bg-white px-3 text-sm text-hisaab-ink"
            />
            <p className="mt-1.5 text-xs text-hisaab-muted">
              Used only to unlock your PDF in memory. Never stored. Two wrong tries trigger a short wait.
            </p>
          </div>
        )}

        {/* Consent */}
        <label className="mt-8 flex cursor-pointer items-start gap-3 rounded-card border border-hisaab-border bg-white p-4 transition-colors duration-150 hover:border-hisaab-teal/50">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={() => setConsentAccepted(!consentAccepted)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-hisaab-border accent-hisaab-teal"
          />
          <span className="text-sm leading-relaxed text-hisaab-ink">
            I agree to the privacy notice (version {consentVersion}). My file is read in memory and
            never stored.
          </span>
        </label>
        <button
          type="button"
          onClick={() => onNavigate('privacy-notice')}
          className="mt-2 rounded-control text-sm font-semibold text-hisaab-teal-dark transition-colors duration-150 hover:underline"
        >
          Read the privacy notice
        </button>

        <button
          type="submit"
          disabled={busy || !file || !consentAccepted}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-control bg-hisaab-teal text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-hisaab-teal-dark disabled:cursor-not-allowed disabled:bg-hisaab-border disabled:text-hisaab-muted"
        >
          {busy ? 'Reading your statement…' : 'Upload and preview'}
        </button>
        {!file && consentAccepted && (
          <p className="mt-2 text-center text-xs text-hisaab-muted">Choose a file to continue.</p>
        )}
      </form>
    </div>
  )
}
