import { useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { ApiError, uploadDocument, type UploadResponse } from '../lib/api'
import { BankIcon, FileIcon, PhoneIcon, UploadIcon } from './Icons'
import { Alert, Button, Checkbox, Input, useToast } from './ui'

type UploadViewProps = {
  csrf: string
  consentVersion: string
  onUploaded: (response: UploadResponse) => void
  onNavigate: (view: string) => void
}

const ALLOWED_UPLOAD_EXT: Record<string, string> = {
  bank_statement: '.xls,.xlsx,.csv,.pdf',
  upi_report: '.json,.csv,.pdf',
}

type Kind = 'bank_statement' | 'upi_report'

export default function UploadView({ csrf, consentVersion, onUploaded, onNavigate }: UploadViewProps) {
  const { show } = useToast()
  const [kind, setKind] = useState<Kind>('bank_statement')
  const [file, setFile] = useState<File | null>(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pdfPasswordRef = useRef<HTMLInputElement>(null)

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

  const focusPdfPassword = () => {
    pdfPasswordRef.current?.focus()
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
      const apiErr = err instanceof ApiError ? err : null
      const message = apiErr?.message || (err instanceof Error ? err.message : 'Upload failed. Try again.')
      setError(message)
      show({ tone: 'danger', title: 'Upload failed', message })
      if (err instanceof ApiError && err.code.startsWith('pdf_password')) {
        requestAnimationFrame(focusPdfPassword)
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
      <h1 className="text-2xl font-bold tracking-tight text-ink">Upload your statements</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        Two files from the same month: your bank statement and your Google Pay statement. Your file
        is read in memory and never stored.
      </p>

      {error && (
        <Alert tone="danger" title="Upload error">
          {error}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="mt-8">
        <fieldset>
          <legend className="text-sm font-semibold text-ink">1 · What are you uploading?</legend>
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
                      ? 'border-primary bg-primary-tint/50 ring-1 ring-primary'
                      : 'border-border bg-white hover:border-primary/50'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${active ? 'text-primary' : 'text-muted'}`}>
                    {option.icon}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-muted">{option.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <fieldset className="mt-8">
          <legend className="text-sm font-semibold text-ink">2 · Choose the file</legend>

          {file ? (
            <div className="mt-3 flex items-center gap-3 rounded-card border border-border bg-white p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary-tint text-primary">
                <FileIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                <p className="mt-0.5 text-xs tabular-nums text-muted">
                  {Math.max(1, Math.round(file.size / 1024))} KB · ready to upload
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectFile(null)
                  if (fileInputRef.current) fileInputRef.current.value = ''
                }}
                className="shrink-0 rounded-control px-2 py-1 text-sm font-semibold text-danger transition-colors duration-150 hover:underline"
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
                  ? 'border-primary bg-primary-tint/60'
                  : 'border-border bg-white hover:border-primary/60 hover:bg-primary-tint/30'
              }`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-tint text-primary">
                <UploadIcon className="h-6 w-6" />
              </span>
              <span className="text-sm font-semibold text-ink">Drag &amp; drop your file here</span>
              <span className="text-xs text-muted">or click to browse · up to 10 MB, 5,000 rows</span>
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

        {isPdf && (
          <div className="mt-6">
            <Input
              label="PDF password"
              hint="Used only to unlock your PDF in memory. Never stored. Two wrong tries trigger a short wait."
              type="password"
              value={pdfPassword}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setPdfPassword(event.target.value)}
              placeholder="Leave blank unless your PDF is locked"
              ref={pdfPasswordRef}
              className="w-full"
            />
          </div>
        )}

        <Checkbox
          label={
            <>
              I agree to the privacy notice (version {consentVersion}). My file is read in memory and
              never stored.
            </>
          }
          checked={consentAccepted}
          onChange={() => setConsentAccepted(!consentAccepted)}
          error={!consentAccepted && busy ? 'You must accept the privacy notice to continue.' : undefined}
        />
        <button
          type="button"
          onClick={() => onNavigate('privacy-notice')}
          className="mt-2 rounded-control text-sm font-semibold text-primary-dark transition-colors duration-150 hover:underline"
        >
          Read the privacy notice
        </button>

        <Button
          type="submit"
          disabled={busy || !file || !consentAccepted}
        >
          {busy ? 'Reading your statement…' : 'Upload and preview'}
        </Button>
        {!file && consentAccepted && (
          <p className="mt-2 text-center text-xs text-muted">Choose a file to continue.</p>
        )}
      </form>
    </div>
  )
}
