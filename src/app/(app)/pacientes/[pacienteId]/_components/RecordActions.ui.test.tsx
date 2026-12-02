/** «Atención de hoy» actions: «Nueva consulta» leads, «Marcar como atendido» steps down to secondary. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }))

const { RecordActions } = await import('./RecordActions')

const entry = { id: 'e1', status: 'IN_CONSULTATION' as const, attendingBy: { id: 'u1', name: 'Dra. A' }, isToday: true }
const viewer = { id: 'u1', canSupervise: false }

function renderActions(consultation: { href: string; label: string; icon: 'plus' | 'edit' } | null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordActions entry={entry} viewer={viewer} openEntry={null} consultation={consultation} />
    </QueryClientProvider>,
  )
}

describe('RecordActions', () => {
  it('shows «Nueva consulta» as the main action, before «Marcar como atendido»', () => {
    renderActions({ href: '/consultas/paciente/p1/nueva', label: 'Nueva consulta', icon: 'plus' })
    const link = screen.getByRole('link', { name: 'Nueva consulta' })
    expect(link).toHaveAttribute('href', '/consultas/paciente/p1/nueva')
    const finish = screen.getByRole('button', { name: 'Marcar como atendido' })
    expect(link.compareDocumentPosition(finish) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(link.className).toMatch(/primary/)
    expect(finish.className).toMatch(/secondary/)
  })

  it('without the offer, «Marcar como atendido» stays the main action', () => {
    renderActions(null)
    expect(screen.queryByRole('link', { name: 'Nueva consulta' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar como atendido' }).className).toMatch(/primary/)
  })
})
