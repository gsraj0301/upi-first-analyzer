import { useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError, uploadDocument, type UploadResponse } from '../lib/api'
import { BankIcon, FileIcon, PhoneIcon, UploadIcon } from './Icons'
import { PageHeading } from './PageHeading'
import { Alert, Button, Checkbox, Input, useToast } from './ui'

type UploadViewProps = {
  csrf: string
  consentVersion: string
  onUploaded: (response: UploadResponse) => void | Promise<void>
}

const ALLOWED_UPLOAD_EXT: Record<string, string> = {
  bank_statement: '.xls,.xlsx,.csv,.pdf',
  upi_report: '.json,.csv,.pdf',
}

type Kind = 'bank_statement' | 'upi_report'

function friendlyUploadError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'pdf_password_required') {
      return 'This PDF is locked. Enter its password below to open it.'
    }
    if (error.code.startsWith('pdf_password')) {
      return "That password didn't open the PDF. Check it and try again."
    }
    return error.message
  }
  if (error instanceof Error) return error.message
  return "We couldn't read this file. Try again, or use the Excel or CSV version of your statement."
}

export default function UploadView({ csrf, consentVersion, onUploaded }: UploadViewProps) {
  const navigate = useNavigate()
  const { show } = useToast()
  const [kind, setKind] = useState<Kind>('bank_statement')
  const [file, setFile] = useState<File | null>(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [showPdfPassword, setShowPdfPassword] = useState(false)
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [consentHint, setConsentHint] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pdfPasswordRef = useRef<HTMLInputElement>(null)

  const isPdf = !!file && file.name.toLowerCase().endsWith('.pdf')

  const selectFile = (next: File | null) => {
    setFile(next)
    setPdfPassword('')
    setShowPdfPassword(false)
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
    if (!file) {
      setError('Choose a statement file first.')
      return
    }
    if (!consentAccepted) {
      setConsentHint(true)
      return
    }
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const response = await uploadDocument(
        file,
        kind,
        'auto',
        consentVersion,
        csrf,
        pdfPassword || undefined,
      )
      await onUploaded(response)
    } catch (err) {
      const message = friendlyUploadError(err)
      setError(message)
      show({ tone: 'danger', title: "Couldn't read that file", message })
      if (err instanceof ApiError && err.code.startsWith('pdf_password')) {
        setShowPdfPassword(true)
        requestAnimationFrame(() => pdfPasswordRef.current?.focus())
      }
    } finally {
      setBusy(false)
    }
  }

  const kindOptions: Array<{ value: Kind; label: string; hint: string; icon: React.ReactNode }> = [
    {
      value: 'bank_statement',
      label: 'Bank statement',
      hint: 'HDFC · Excel, CSV or PDF',
      icon: <BankIcon className="h-5 w-5" />,
    },
    {
      value: 'upi_report',
      label: 'UPI report',
      hint: 'Google Pay · PDF, CSV or JSON',
      icon: <PhoneIcon className="h-5 w-5" />,
    },
  ]

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeading
        eyebrow="Step 1 of 2"
        title="Upload your statements"
        description="Upload your HDFC bank statement or your Google Pay report. We’ll show your summary straight away and only ask you to review rows that need attention. Files are read in memory and never stored."
      />

      {error && (
        <Alert tone="danger" title="We couldn't read that file" className="mb-6">
          {error}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        <fieldset>
          <legend className="text-sm font-semibold text-ink">What are you uploading?</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Statement type">
            {kindOptions.map((option) => {
              const active = kind === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={busy}
                  onClick={() => changeKind(option.value)}
                  className={`flex min-h-[64px] items-start gap-3 rounded-card border p-4 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? 'border-brand bg-brand-soft/60 ring-1 ring-brand'
                      : 'border-line bg-white hover:border-brand/50'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${active ? 'text-brand-deep' : 'text-ink-muted'}`}>
                    {option.icon}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{option.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-ink">Choose the file</legend>

          {file ? (
            <div className="mt-3 flex items-center gap-3 rounded-card border border-line bg-white p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-chip bg-brand-soft text-brand-deep">
                <FileIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  <span className="tabular-nums">{Math.max(1, Math.round(file.size / 1024))} KB</span>
                  {' · '}
                  {kind === 'bank_statement' ? 'Bank statement' : 'UPI report'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  selectFile(null)
                  if (fileInputRef.current) fileInputRef.current.value = ''
                }}
                className="min-h-[44px] shrink-0 rounded-control px-2.5 text-sm font-semibold text-danger transition-colors duration-150 hover:underline disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
              className={`mt-3 flex min-h-[200px] w-full flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed px-6 py-12 text-center transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                dragActive
                  ? 'border-brand bg-brand-soft/70'
                  : 'border-brand/50 bg-white hover:border-brand hover:bg-brand-soft/40'
              }`}
              aria-describedby="upload-limits"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-deep">
                <UploadIcon className="h-6 w-6" />
              </span>
              <span className="text-base font-semibold text-ink">
                Drop your statement here or tap to choose
              </span>
              <span id="upload-limits" className="text-xs text-ink-muted">
                Up to 10 MB, 5,000 rows, 200 PDF pages · .xls, .xlsx, .csv, .pdf, .json
              </span>
            </button>
          )}

          <input
            ref={fileInputRef}
            id="statement-file"
            type="file"
            tabIndex={-1}
            accept={ALLOWED_UPLOAD_EXT[kind]}
            onChange={(event) => selectFile(event.target.files?.[0] || null)}
            className="sr-only"
            aria-hidden="true"
          />
        </fieldset>

        {isPdf && !showPdfPassword && (
          <button
            type="button"
            onClick={() => {
              setShowPdfPassword(true)
              requestAnimationFrame(() => pdfPasswordRef.current?.focus())
            }}
            className="inline-flex min-h-[44px] items-center rounded-control text-sm font-semibold text-brand-deep underline underline-offset-2 hover:text-brand"
          >
            Is your PDF locked? Enter its password
          </button>
        )}

        {isPdf && showPdfPassword && (
          <div>
            <Input
              label="PDF password"
              hint="Used only to open the file. We never store it. Two wrong tries trigger a short wait."
              type="password"
              autoComplete="off"
              value={pdfPassword}
              onChange={(event) => setPdfPassword(event.target.value)}
              placeholder="Leave blank unless your PDF is locked"
              ref={pdfPasswordRef}
              className="w-full"
              disabled={busy}
            />
          </div>
        )}

        <div>
          <Checkbox
            label={
              <>
                I agree to the privacy notice (version {consentVersion}). My file is read in memory
                and never stored.
              </>
            }
            checked={consentAccepted}
            onChange={() => {
              setConsentAccepted(!consentAccepted)
              setConsentHint(false)
            }}
            error={consentHint ? 'Please accept the privacy notice to continue.' : undefined}
            disabled={busy}
          />
          <Link
            to="/privacy"
            className="mt-2 inline-flex min-h-[44px] items-center rounded-control text-sm font-semibold text-brand-deep underline underline-offset-2 transition-colors duration-150 hover:text-brand"
          >
            Read the privacy notice
          </Link>
        </div>

        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Button
            type="submit"
            size="lg"
            loading={busy}
            disabled={busy || !file}
            className="w-full sm:w-auto"
          >
            {busy ? 'Reading your statement…' : 'Upload and preview'}
          </Button>
          {!file && (
            <p className="text-xs text-ink-muted">Choose a file to continue.</p>
          )}
          {file && !consentAccepted && (
            <p className="text-xs text-ink-muted">Tick the privacy notice to continue.</p>
          )}
          {busy && (
            <p className="text-xs text-ink-muted">
              This can take a few seconds for large PDFs.
            </p>
          )}
        </div>

        <p className="text-xs leading-relaxed text-ink-muted">
          Already checked both statements? Go straight to{' '}
          <button
            type="button"
            onClick={() => navigate('/reconcile')}
            className="min-h-[44px] font-semibold text-brand-deep underline underline-offset-2 hover:text-brand"
          >
            Matches
          </button>
          .
        </p>
      </form>
    </div>
  )
}
