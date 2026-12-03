'use client'

import { useMutation } from '@tanstack/react-query'

import { Alert, Button, type ButtonSize, type ButtonVariant } from '@/components/ui'
import type { IconName } from '@/components/ui/Icon/Icon'
import { errorMessage } from '@/i18n/es/errors'
import { reportButtonCopy as copy } from '@/i18n/es/reports'
import { api, type DownloadedFile } from '@/lib/http/api-client'

import styles from './pdf-download-button.module.scss'

/** A long history renders for a few seconds on the server; slow phones on cellular need margin. */
const DOWNLOAD_TIMEOUT_MS = 60_000

type PdfDownloadButtonProps = {
  /** An API_ROUTES.reports path (ids only; never names or filters in the URL). */
  path: string
  /** Sent as a POST body when given (the bitácora's filters). */
  body?: Record<string, string>
  label: string
  /** File name when the server doesn't send one. */
  fallbackFileName: string
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: IconName
  className?: string
}

/** Hands the browser a file it already has in memory, as a download. */
function saveFile({ blob, fileName }: DownloadedFile, fallback: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName ?? fallback
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  // Revoked later: some browsers read the URL after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Generates a PDF report on the server and downloads it. The route checks the permission again;
 * hiding this button is cosmetic. Nothing changes on the server, so there is nothing to invalidate.
 */
export function PdfDownloadButton({
  path,
  body,
  label,
  fallbackFileName,
  variant = 'secondary',
  size,
  icon = 'download',
  className,
}: PdfDownloadButtonProps) {
  const download = useMutation({
    mutationFn: () => api.download(path, body, { timeoutMs: DOWNLOAD_TIMEOUT_MS }),
    onSuccess: (file) => saveFile(file, fallbackFileName),
  })

  return (
    <div className={className ? `${styles['pdf-download']} ${className}` : styles['pdf-download']}>
      <Button
        type="button"
        variant={variant}
        size={size}
        iconStart={icon}
        disabled={download.isPending}
        aria-busy={download.isPending || undefined}
        onClick={() => download.mutate()}
      >
        {download.isPending ? copy.generating : label}
      </Button>
      {download.isError ? (
        <Alert tone="error" role="alert">
          {`${copy.failed} ${errorMessage(download.error)}`}
        </Alert>
      ) : null}
    </div>
  )
}
