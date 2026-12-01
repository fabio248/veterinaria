import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'
import { ROUTES } from '@/lib/routes'
import type { TodaySummary } from '@/modules/arrival/schema/today.schema'

import { ArrivalSearch } from './ArrivalSearch'
import { TodayDashboard } from './TodayDashboard'

// The search request never leaves the test.
vi.mock('@/lib/http/api-client', () => ({
  api: { post: vi.fn(async () => ({ patients: [], people: [] })) },
}))

const NOW = '2026-12-01T16:58:00.000Z'

function patient(name: string, fileNumber: string) {
  return { id: `p-${name}`, name, fileNumber, ownerName: 'Rosa Idalia Alvarado' }
}

const SUMMARY: TodaySummary = {
  clinicDate: '2026-12-01',
  generatedAt: NOW,
  nextTurnNumber: 12,
  counts: { waiting: 4, inAttention: 1, attended: 6 },
  emergencies: { count: 1, oldest: { petName: 'Rocky', turnNumber: 9, arrivedAt: '2026-12-01T16:20:00.000Z' } },
  longestWaitMinutes: 38,
  arrivals: [
    {
      entryId: 'e11',
      turnNumber: 11,
      status: QueueStatus.WAITING,
      isEmergency: false,
      arrivedAt: '2026-12-01T16:42:00.000Z',
      patient: patient('Canela', '2026-2'),
    },
    {
      entryId: 'e9',
      turnNumber: 9,
      status: QueueStatus.CALLED,
      isEmergency: true,
      arrivedAt: '2026-12-01T16:20:00.000Z',
      patient: patient('Rocky', 'A-123'),
    },
    {
      entryId: 'e8',
      turnNumber: 8,
      status: QueueStatus.IN_CONSULTATION,
      isEmergency: false,
      arrivedAt: '2026-12-01T16:05:00.000Z',
      patient: patient('Michi', '2026-6'),
    },
  ],
  arrivalsTotal: 11,
  recentlyAttended: [{ ...patient('Toby', '2026-9'), lastVisitAt: '2026-11-20T16:00:00.000Z' }],
  openConsultations: { count: 1, consultationId: 'c1' },
}

const EMPTY_DAY: TodaySummary = {
  ...SUMMARY,
  nextTurnNumber: 1,
  counts: { waiting: 0, inAttention: 0, attended: 0 },
  emergencies: { count: 0, oldest: null },
  longestWaitMinutes: null,
  arrivals: [],
  arrivalsTotal: 0,
  recentlyAttended: [],
  openConsultations: { count: 0, consultationId: null },
}

function withQueryClient(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe('TodayDashboard', () => {
  it('shows the waiting emergency as a link to the queue, with an icon and text', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    const link = screen.getByRole('link', { name: /1 emergencia en espera/ })
    expect(link).toHaveAttribute('href', ROUTES.queue)
    expect(link).toHaveTextContent('Rocky · Turno 9 · desde las')
    expect(link.querySelector('svg')).not.toBeNull()
  })

  it('shows the counts and the longest wait', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    const stats = screen.getByRole('region', { name: 'Hoy en la clínica' })
    const terms = within(stats).getAllByRole('term').map((term) => term.textContent)
    const values = within(stats).getAllByRole('definition').map((value) => value.textContent)
    expect(terms).toEqual(['En espera', 'En atención', 'Atendidos'])
    expect(values).toEqual(['4', '1', '6'])
    expect(stats).toHaveTextContent('Espera más larga: 38 min')
  })

  it('lists today’s arrivals linking to their ticket, with a text status and an emergency badge', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    const section = screen.getByRole('region', { name: 'Llegadas de hoy' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(3)

    const canela = within(rows[0]).getByRole('link')
    expect(canela).toHaveAttribute('href', ROUTES.arrivalTicket('e11'))
    expect(canela).toHaveTextContent(/Turno 11.*Canela.*2026-2.*Rosa Idalia Alvarado.*En espera/)
    expect(within(rows[1]).getByRole('link')).toHaveTextContent('Emergencia')
    expect(within(rows[2]).getByRole('link')).toHaveTextContent('En atención')

    expect(within(section).getByRole('link', { name: 'Ver cola' })).toHaveAttribute('href', ROUTES.queue)
    expect(section).toHaveTextContent('Y 8 más en la cola.')
  })

  it('offers each recently attended patient a «+» link to the add-to-queue page', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    const add = screen.getByRole('link', { name: 'Agregar a Toby a la cola' })
    expect(add).toHaveAttribute('href', ROUTES.arrivalPatient('p-Toby'))
    expect(screen.getByRole('region', { name: 'Atendidos recientemente' })).toHaveTextContent('20 nov')
  })

  it('links the single open consultation from earlier days', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    expect(screen.getByRole('link', { name: /1 consulta de días anteriores sigue sin cerrar/ })).toHaveAttribute(
      'href',
      ROUTES.clinical.detail('c1'),
    )
  })

  it('shows several open consultations without a link', () => {
    render(<TodayDashboard summary={{ ...SUMMARY, openConsultations: { count: 3, consultationId: null } }} />)
    expect(screen.getByText('3 consultas de días anteriores siguen sin cerrar')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /consultas de días anteriores/ })).not.toBeInTheDocument()
  })

  it('leaves the open consultations item out without consultations:read', () => {
    render(<TodayDashboard summary={{ ...SUMMARY, openConsultations: null }} />)
    expect(screen.queryByText(/sin cerrar/)).not.toBeInTheDocument()
  })

  it('makes an empty day look intentional', () => {
    render(<TodayDashboard summary={EMPTY_DAY} />)
    expect(screen.getByRole('heading', { name: 'Aún no llega nadie hoy' })).toBeInTheDocument()
    expect(screen.getByText('El primer paciente que registres recibirá el turno 1.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Hoy en la clínica' })).toHaveTextContent('Nadie en espera ahora.')
    expect(screen.queryByRole('link', { name: /emergencia/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver cola' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Atendidos recientemente' })).not.toBeInTheDocument()
    expect(screen.queryByText(/sin cerrar/)).not.toBeInTheDocument()
  })
})

describe('ArrivalSearch with the dashboard', () => {
  function renderSearch() {
    return render(
      withQueryClient(
        <ArrivalSearch subtitle="mar, 1 dic · Próximo turno 12" dashboard={<TodayDashboard summary={SUMMARY} />} />,
      ),
    )
  }

  it('keeps the title and shows the date line, the dashboard and one register CTA per breakpoint while empty', () => {
    renderSearch()
    expect(screen.getByRole('heading', { level: 1, name: 'Registrar llegada' })).toBeInTheDocument()
    expect(screen.getByText('mar, 1 dic · Próximo turno 12')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Llegadas de hoy' })).toBeInTheDocument()
    // Desktop header CTA and phone bottom CTA: CSS shows one of them (jsdom applies the
    // phone-first styles, so only the bottom one is exposed).
    const ctas = screen.getAllByRole('link', { name: 'Registrar nuevo paciente', hidden: true })
    expect(ctas).toHaveLength(2)
    for (const cta of ctas) expect(cta).toHaveAttribute('href', ROUTES.arrivalNewPatient())
    expect(screen.getAllByRole('link', { name: 'Registrar nuevo paciente' })).toHaveLength(1)
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription(/Busca primero/)
  })

  it('replaces the dashboard with the search as soon as the user types, and brings it back when cleared', async () => {
    const user = userEvent.setup()
    renderSearch()
    await user.type(screen.getByRole('searchbox'), 'c')
    expect(screen.queryByRole('region', { name: 'Llegadas de hoy' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /emergencia en espera/ })).not.toBeInTheDocument()
    // Only the search's own register link, which carries the query over.
    expect(screen.getAllByRole('link', { name: 'Registrar nuevo paciente', hidden: true })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Borrar búsqueda' }))
    expect(screen.getByRole('region', { name: 'Llegadas de hoy' })).toBeInTheDocument()
  })
})
