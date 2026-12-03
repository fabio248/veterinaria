import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithQueryClient } from '@/test/query-client'

import { PdfDownloadButton } from './PdfDownloadButton'

describe('PdfDownloadButton', () => {
  const createObjectURL = vi.fn(() => 'blob:report')
  const revokeObjectURL = vi.fn()
  let clicked: HTMLAnchorElement[] = []

  beforeEach(() => {
    clicked = []
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows «Generando PDF…» while the server renders, then downloads the file it named', async () => {
    let answer!: (response: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
    vi.stubGlobal('fetch', fetchMock)
    renderWithQueryClient(<PdfDownloadButton path="/api/reports/patients/p1" label="Descargar expediente (PDF)" fallbackFileName="expediente.pdf" />)

    await userEvent.click(screen.getByRole('button', { name: 'Descargar expediente (PDF)' }))
    const busy = screen.getByRole('button', { name: 'Generando PDF…' })
    expect(busy).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith('/api/reports/patients/p1', expect.objectContaining({ method: 'GET' }))

    answer(new Response('%PDF-1.3', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="expediente-2026-0012.pdf"' } }))
    await waitFor(() => expect(clicked).toHaveLength(1))
    expect(clicked[0].download).toBe('expediente-2026-0012.pdf')
    expect(clicked[0].href).toBe('blob:report')
    expect(await screen.findByRole('button', { name: 'Descargar expediente (PDF)' })).toBeEnabled()
  })

  it('sends the bitácora filters in a POST body, not in the URL', async () => {
    const fetchMock = vi.fn(async () => new Response('%PDF', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderWithQueryClient(<PdfDownloadButton path="/api/reports/audit-log" body={{ entityId: 'ana@example.com' }} label="Descargar PDF" fallbackFileName="bitacora.pdf" />)

    await userEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }))
    await waitFor(() => expect(clicked).toHaveLength(1))
    expect(fetchMock).toHaveBeenCalledWith('/api/reports/audit-log', expect.objectContaining({ method: 'POST', body: JSON.stringify({ entityId: 'ana@example.com' }) }))
    expect(clicked[0].download).toBe('bitacora.pdf')
  })

  it('says why it failed, and pressing again retries', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    renderWithQueryClient(<PdfDownloadButton path="/api/reports/queue/today" label="Resumen del día (PDF)" fallbackFileName="atenciones.pdf" />)

    await userEvent.click(screen.getByRole('button', { name: 'Resumen del día (PDF)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^No se pudo generar el PDF\./)
    expect(clicked).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: 'Resumen del día (PDF)' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })
})
