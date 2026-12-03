import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { QueueStatus } from '@/generated/prisma/enums'
import { ROUTES } from '@/lib/routes'
import type { TodaySummary } from '@/modules/arrival/schema/today.schema'
import { createTestQueryClient } from '@/test/query-client'

import { api } from '@/lib/http/api-client'

import { ArrivalSearch } from './ArrivalSearch'
import { TodayDashboard, TodaySection } from './TodayDashboard'

// The search request never leaves the test.
const HIT = {
  id: 'p-hit',
  fileNumber: '2026-77',
  name: 'Copito',
  species: 'CAT',
  speciesOther: null,
  sex: 'UNKNOWN',
  breed: null,
  birthDate: null,
  birthDateEstimated: false,
  lastVisitAt: null,
  owner: { id: 'o1', displayName: 'Ana López', phoneMasked: null, duiMasked: null },
  matchedOn: ['petName'],
  matchedPerson: null,
  todayEntries: [],
}

vi.mock('@/lib/http/api-client', () => ({
  api: { post: vi.fn(async () => ({ patients: [HIT], people: [] })) },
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
  const client = createTestQueryClient()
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

  it('lists today’s arrivals with a text status and an emergency badge, and one link to the queue', () => {
    render(<TodayDashboard summary={SUMMARY} />)
    const section = screen.getByRole('region', { name: 'Llegadas de hoy' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(3)

    expect(rows[0]).toHaveTextContent(/Turno 11.*Canela.*2026-2.*Rosa Idalia Alvarado.*En espera/)
    expect(rows[1]).toHaveTextContent('Emergencia')
    expect(rows[2]).toHaveTextContent('En atención')

    // Rows are not links: the ticket screen (with «Deshacer») is only for right after registering.
    for (const row of rows) expect(within(row).queryByRole('link')).not.toBeInTheDocument()
    expect(within(section).getAllByRole('link')).toHaveLength(1)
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

  it('drops the last results the moment the box is cleared, before the debounce catches up', async () => {
    const user = userEvent.setup()
    renderSearch()
    await user.type(screen.getByRole('searchbox'), 'copito')
    expect(await screen.findByRole('link', { name: /Copito/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar búsqueda' }))
    // Right away, not 250 ms later: no stale row above the dashboard.
    expect(screen.queryByRole('link', { name: /Copito/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/resultado/)).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Llegadas de hoy' })).toBeInTheDocument()
  })
})

describe('ArrivalSearch when the summary failed to load', () => {
  it('still renders the search, with a quiet notice instead of the dashboard, and still searches', async () => {
    const user = userEvent.setup()
    render(withQueryClient(<ArrivalSearch subtitle="mar, 1 dic" dashboard={<TodaySection summary={null} />} />))

    expect(screen.getByRole('heading', { level: 1, name: 'Registrar llegada' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    expect(screen.getByText(/No se pudo cargar el resumen de hoy/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Llegadas de hoy' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox'), 'copito')
    expect(await screen.findByRole('link', { name: /Copito/ })).toBeInTheDocument()
  })
})

describe('ArrivalSearch as «Expedientes» (records mode)', () => {
  const PERSON = { id: 'o2', displayName: 'Rosa Alvarado', phoneMasked: '7•••-••12', duiMasked: null, petCount: 0 }

  /** A mouse/trackpad (desktop) or a touch screen (phone): what `(hover: hover) and (pointer: fine)` answers. */
  function pointer(fine: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: fine, media: query, addEventListener() {}, removeEventListener() {} }))
  }

  it('is focused on open on desktop and has no arrival actions or dashboard', () => {
    pointer(true)
    render(withQueryClient(<ArrivalSearch mode="records" />))
    expect(screen.getByRole('heading', { level: 1, name: 'Expedientes' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveFocus()
    expect(screen.queryByRole('link', { name: 'Registrar nuevo paciente', hidden: true })).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('is not focused on open on a phone (no keyboard over the screen)', () => {
    pointer(false)
    render(withQueryClient(<ArrivalSearch mode="records" />))
    expect(screen.getByRole('searchbox')).not.toHaveFocus()
    vi.unstubAllGlobals()
  })

  it('opens the expediente straight from a result; owners without the pet are not offered', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ patients: [HIT], people: [PERSON] })
    const user = userEvent.setup()
    render(withQueryClient(<ArrivalSearch mode="records" />))
    await user.type(screen.getByRole('searchbox'), 'copito')

    expect(await screen.findByRole('link', { name: /Copito/ })).toHaveAttribute('href', ROUTES.patientRecord('p-hit'))
    expect(screen.getByText(/1 resultado/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Nueva mascota para/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Registrar nuevo paciente', hidden: true })).not.toBeInTheDocument()
  })

  it('«Llegada» keeps opening the arrival screen', async () => {
    const user = userEvent.setup()
    render(withQueryClient(<ArrivalSearch />))
    await user.type(screen.getByRole('searchbox'), 'copito')
    expect(await screen.findByRole('link', { name: /Copito/ })).toHaveAttribute('href', ROUTES.arrivalPatient('p-hit'))
  })
})
