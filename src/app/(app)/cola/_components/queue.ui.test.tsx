import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PatientSex, PatientSpecies, QueueStatus, VisitReason } from '@/generated/prisma/enums'
import type { QueueEntryView, QueueSnapshot } from '@/modules/queue/schema/queue.schema'

import { QUEUE_QUERY_KEY } from './EntryDetail'
import { QueueBoard } from './QueueBoard'
import { QueueRow } from './QueueRow'
import { nextToCall } from './queue-views'

const navigation = vi.hoisted(() => ({ replace: vi.fn(), search: '' }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cola',
  useSearchParams: () => new URLSearchParams(navigation.search),
}))
// Phone and desktop render the same list; the detail placement doesn't matter here.
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
// Polling and «Llamar siguiente» never leave the test.
vi.mock('@/lib/http/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/http/api-client')>()),
  api: { get: vi.fn(() => new Promise(() => {})), post: vi.fn(async () => ({ entry: {} })) },
}))

const NOW = '2026-12-01T16:58:00.000Z'
const VIEWER = { id: 'u-vet-a', canSupervise: false }

function entry(turnNumber: number, name: string, overrides: Partial<QueueEntryView> = {}): QueueEntryView {
  return {
    id: `e${turnNumber}`,
    turnNumber,
    status: QueueStatus.WAITING,
    isEmergency: false,
    reasons: [VisitReason.CONSULTATION],
    note: null,
    arrivedAt: '2026-12-01T16:40:00.000Z',
    calledAt: null,
    startedAt: null,
    cancelReason: null,
    noShowAuto: false,
    visitId: null,
    timesToday: 1,
    patient: {
      id: `p${turnNumber}`,
      name,
      fileNumber: `2026-${turnNumber}`,
      species: PatientSpecies.DOG,
      speciesOther: null,
      sex: PatientSex.MALE,
      isNew: false,
      canDelete: false,
    },
    owner: { id: `o${turnNumber}`, displayName: 'Rosa Idalia Alvarado', phoneMasked: null },
    broughtBy: null,
    attendingBy: null,
    ...overrides,
  }
}

function snapshot(overrides: Partial<QueueSnapshot> = {}): QueueSnapshot {
  return {
    clinicDate: '2026-12-01',
    serverNow: NOW,
    // Server order: emergencies first, then the sort key, then the turn.
    waiting: [
      entry(9, 'Rocky', { isEmergency: true, reasons: [VisitReason.EMERGENCY] }),
      entry(7, 'Simba', { status: QueueStatus.CALLED, calledAt: '2026-12-01T16:50:00.000Z' }),
      entry(11, 'Canela'),
    ],
    inConsultation: [entry(8, 'Michi', { status: QueueStatus.IN_CONSULTATION, startedAt: '2026-12-01T16:30:00.000Z' })],
    noShow: [],
    done: [entry(6, 'Toby', { status: QueueStatus.DONE }), entry(5, 'Nala', { status: QueueStatus.DONE })],
    cancelled: [entry(4, 'Coco', { status: QueueStatus.CANCELLED })],
    openFromPreviousDays: [],
    ...overrides,
  }
}

function renderBoard(initial: QueueSnapshot = snapshot()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <QueueBoard initialSnapshot={initial} viewer={VIEWER} />
    </QueryClientProvider>,
  )
  return { ...view, client }
}

beforeEach(() => {
  navigation.search = ''
  navigation.replace.mockClear()
})

describe('nextToCall', () => {
  it('takes the first WAITING entry in the server order, so an emergency comes first', () => {
    expect(nextToCall(snapshot().waiting)?.patient.name).toBe('Rocky')
  })

  it('skips entries that were already called', () => {
    const waiting = [entry(7, 'Simba', { status: QueueStatus.CALLED }), entry(11, 'Canela'), entry(12, 'Luna')]
    expect(nextToCall(waiting)?.patient.name).toBe('Canela')
  })

  it('is null when nobody is waiting to be called', () => {
    expect(nextToCall([])).toBeNull()
    expect(nextToCall([entry(7, 'Simba', { status: QueueStatus.CALLED })])).toBeNull()
  })
})

describe('QueueBoard count tabs', () => {
  it('shows three tabs with the counts already loaded, none pressed by default', () => {
    renderBoard()
    const tabs = screen.getByRole('group', { name: 'Estado de la cola' })
    expect(within(tabs).getAllByRole('button')).toHaveLength(3)
    expect(within(tabs).getByRole('button', { name: 'En espera 3' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(tabs).getByRole('button', { name: 'En atención 1' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(tabs).getByRole('button', { name: 'Atendidos 2' })).toHaveAttribute('aria-pressed', 'false')
    // The less frequent views stay reachable, with their counts.
    expect(screen.getByRole('button', { name: 'No se presentaron (0)' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Cancelados (1)' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('lists the whole day by default: waiting, then in consultation, then done', () => {
    renderBoard()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Emergencias (1)', 'En espera (2)', 'En atención (1)', 'Atendidos (2)'])
    const rows = screen.getAllByRole('button', { name: /^Turno \d+, / }).map((row) => row.getAttribute('aria-label') ?? row.textContent)
    expect(rows.map((row) => row?.match(/Turno (\d+)/)?.[1])).toEqual(['9', '7', '11', '8', '6', '5'])
    // Cancelled and no-show turns stay behind their own links.
    expect(screen.queryByRole('button', { name: 'Turno 4, Coco' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Llamar siguiente/ })).toBeInTheDocument()
  })

  it('turns a filter off when its tab is pressed again', async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')
    navigation.search = 'ver=en-atencion'
    renderBoard()
    await userEvent.click(screen.getByRole('button', { name: /^En atención/ }))
    expect(replaceState).toHaveBeenCalledWith(null, '', '/cola')
    navigation.search = 'ver=cancelados'
    renderBoard()
    await userEvent.click(screen.getAllByRole('button', { name: /^Cancelados/ }).at(-1)!)
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '/cola')
    replaceState.mockRestore()
  })

  it('switches the view through the URL', async () => {
    // The History API, not the router: switching tabs must not ask the server for the page again.
    const replaceState = vi.spyOn(window.history, 'replaceState')
    renderBoard()
    await userEvent.click(screen.getByRole('button', { name: /^Atendidos/ }))
    expect(replaceState).toHaveBeenCalledWith(null, '', '/cola?ver=atendidos')
    await userEvent.click(screen.getByRole('button', { name: /^Cancelados/ }))
    expect(replaceState).toHaveBeenCalledWith(null, '', '/cola?ver=cancelados')
    expect(navigation.replace).not.toHaveBeenCalled()
    replaceState.mockRestore()
  })

  it('presses the tab of the view in the URL and lists only its entries', () => {
    navigation.search = 'ver=atendidos'
    renderBoard()
    expect(screen.getByRole('button', { name: /^Atendidos/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Turno 6, Toby' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Turno 11, Canela' })).not.toBeInTheDocument()
    // «Llamar siguiente» belongs to the waiting list only.
    expect(screen.queryByRole('button', { name: /^Llamar siguiente/ })).not.toBeInTheDocument()
  })

  it('marks a secondary view as pressed and none of the tabs', () => {
    navigation.search = 'ver=cancelados'
    renderBoard()
    expect(screen.getByRole('button', { name: /^Cancelados/ })).toHaveAttribute('aria-pressed', 'true')
    const tabs = screen.getByRole('group', { name: 'Estado de la cola' })
    for (const tab of within(tabs).getAllByRole('button')) expect(tab).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('QueueBoard «Llamar siguiente»', () => {
  it('names the next patient, emergencies first', () => {
    renderBoard()
    const button = screen.getByRole('button', { name: 'Llamar siguiente: Turno 9 · Rocky · Emergencia' })
    expect(button).toBeEnabled()
    expect(button).toHaveTextContent('Turno 9 · Rocky · Emergencia')
  })

  it('names the first waiting patient when there is no emergency', () => {
    renderBoard(snapshot({ waiting: [entry(10, 'Luna'), entry(11, 'Canela')] }))
    expect(screen.getByRole('button', { name: 'Llamar siguiente: Turno 10 · Luna' })).toBeEnabled()
  })

  it('is disabled and says why when nobody is waiting', () => {
    renderBoard(snapshot({ waiting: [] }))
    const button = screen.getByRole('button', { name: /^Llamar siguiente/ })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleName('Llamar siguiente: no hay pacientes en espera')
    expect(button).toHaveTextContent('No hay pacientes en espera')
  })
})

describe('QueueRow', () => {
  function renderRow(row: QueueEntryView, minutes: number | null = 12, selected = false) {
    const onSelect = vi.fn()
    render(
      <ul>
        <QueueRow entry={row} minutes={minutes} selected={selected} onSelect={onSelect} />
      </ul>,
    )
    return { button: screen.getByRole('button'), onSelect }
  }

  it('keeps «Turno N, Mascota» as the name and shows owner, file number, wait and reasons', () => {
    const { button } = renderRow(entry(11, 'Canela', { reasons: [VisitReason.VACCINATION] }))
    expect(button).toHaveAccessibleName('Turno 11, Canela')
    expect(button).toHaveTextContent('2026-11')
    expect(button).toHaveTextContent('Rosa Idalia Alvarado')
    expect(button).toHaveTextContent('12 min')
    expect(button).toHaveTextContent('Vacunas')
    expect(button).not.toHaveTextContent('Emergencia')
  })

  it('flags an emergency with text, not color alone, and shows the other badges', () => {
    const { button } = renderRow(
      entry(9, 'Rocky', {
        isEmergency: true,
        reasons: [VisitReason.EMERGENCY],
        status: QueueStatus.CALLED,
        timesToday: 2,
        broughtBy: { id: 'b1', displayName: 'Douglas Flores' },
      }),
    )
    expect(button).toHaveTextContent('Emergencia')
    expect(button).toHaveTextContent('Llamado')
    expect(button).toHaveTextContent('2.ª vez hoy')
    expect(button).toHaveTextContent('trae: Douglas Flores')
  })

  it('reports selection with aria-pressed and calls onSelect', async () => {
    const { button, onSelect } = renderRow(entry(11, 'Canela'), null, true)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveAttribute('data-entry-id', 'e11')
    await userEvent.click(button)
    expect(onSelect).toHaveBeenCalledOnce()
  })
})

describe('QueueBoard detail focus', () => {
  it('focuses the patient name when a turn opens, and each time another one opens', async () => {
    renderBoard()
    await userEvent.click(screen.getByRole('button', { name: /^Turno 11, Canela/ }))
    expect(screen.getByRole('heading', { name: 'Canela' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: /^Turno 9, Rocky/ }))
    expect(screen.getByRole('heading', { name: 'Rocky' })).toHaveFocus()
  })

  it('closes on Escape even with focus on the body, and returns focus to the row', async () => {
    renderBoard()
    const row = screen.getByRole('button', { name: /^Turno 11, Canela/ })
    await userEvent.click(row)
    act(() => (document.activeElement as HTMLElement).blur())
    expect(document.body).toHaveFocus()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: 'Canela' })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(row).toHaveFocus())
  })

  it('moves focus to the list heading when a refresh removes the open turn', async () => {
    const { client } = renderBoard()
    await userEvent.click(screen.getByRole('button', { name: /^Turno 11, Canela/ }))
    expect(screen.getByRole('heading', { name: 'Canela' })).toHaveFocus()

    // Another phone deleted the patient: the next snapshot no longer has the entry.
    const current = snapshot()
    act(() => {
      client.setQueryData(QUEUE_QUERY_KEY, {
        ...current,
        waiting: current.waiting.filter((item) => item.patient.name !== 'Canela'),
      })
    })

    // React Query notifies its observers on a later tick.
    await vi.waitFor(() => expect(screen.queryByRole('heading', { name: 'Canela' })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('focuses «Eliminar» when the delete confirmation opens', async () => {
    // jsdom has no layout, so no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn()
    const deletable = entry(12, 'Luna', { patient: { ...entry(12, 'Luna').patient, canDelete: true } })
    renderBoard(snapshot({ waiting: [deletable] }))
    await userEvent.click(screen.getByRole('button', { name: /^Turno 12, Luna/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar paciente (registro por error)' }))

    const confirmation = screen.getByRole('group', { name: /^¿Eliminar a Luna/ })
    expect(confirmation.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(within(confirmation).getByRole('button', { name: 'Eliminar' })).toHaveFocus()
  })
})

describe('QueueBoard consultation hand-off', () => {
  const attendedBy = (id: string, displayName: string) => ({ attendingBy: { id, displayName } })

  function renderInConsultation(attending: { id: string; displayName: string }, viewer = VIEWER) {
    navigation.search = 'ver=en-atencion'
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <QueueBoard
          initialSnapshot={snapshot({
            inConsultation: [
              entry(8, 'Michi', {
                status: QueueStatus.IN_CONSULTATION,
                startedAt: '2026-12-01T16:30:00.000Z',
                visitId: 'v8',
                attendingBy: attending,
              }),
            ],
          })}
          viewer={viewer}
        />
      </QueryClientProvider>,
    )
  }

  it('shows who attends in the row', () => {
    renderInConsultation(attendedBy('u-vet-b', 'Dra. Ana López').attendingBy)
    expect(screen.getByRole('button', { name: /^Turno 8, Michi/ })).toHaveTextContent('Atiende: Dra. Ana López')
  })

  it('offers «Tomar la consulta» instead of finishing when another vet attends', async () => {
    renderInConsultation(attendedBy('u-vet-b', 'Dra. Ana López').attendingBy)
    await userEvent.click(screen.getByRole('button', { name: /^Turno 8, Michi/ }))
    expect(screen.getByText(/Dra. Ana López lleva esta consulta/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tomar la consulta' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar como atendido' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Devolver a la cola' })).not.toBeInTheDocument()
  })

  it('lets the vet attending it continue, finish or put it back', async () => {
    renderInConsultation(attendedBy(VIEWER.id, 'Dr. Luis Pérez').attendingBy)
    await userEvent.click(screen.getByRole('button', { name: /^Turno 8, Michi/ }))
    expect(screen.getByRole('link', { name: 'Continuar atención' })).toHaveAttribute('href', '/pacientes/p8?visita=v8')
    expect(screen.getByRole('button', { name: 'Marcar como atendido' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tomar la consulta' })).not.toBeInTheDocument()
  })

  it('lets a supervisor act on any consultation and also take it over', async () => {
    renderInConsultation(attendedBy('u-vet-b', 'Dra. Ana López').attendingBy, { id: 'u-admin', canSupervise: true })
    await userEvent.click(screen.getByRole('button', { name: /^Turno 8, Michi/ }))
    expect(screen.getByRole('button', { name: 'Marcar como atendido' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tomar la consulta' })).toBeInTheDocument()
  })

  it('offers «Reabrir atención» on a turn attended today', async () => {
    navigation.search = 'ver=atendidos'
    renderBoard()
    await userEvent.click(screen.getByRole('button', { name: /^Turno 6, Toby/ }))
    expect(screen.getByRole('button', { name: 'Reabrir atención' })).toBeInTheDocument()
  })
})

describe('QueueBoard clocks', () => {
  // The poll never answers in these tests (see the api mock), so the data only gets older.
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(NOW) })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  it('counts the seconds since the last update, then warns that the list is stale', () => {
    renderBoard()
    expect(screen.getByText('Actualizado ahora')).toBeInTheDocument()

    advance(10_000)
    expect(screen.getByText('Actualizado hace 10 s')).toBeInTheDocument()

    advance(21_000)
    expect(screen.getByText(/^Sin actualizar desde las /)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument()
  })

  it('keeps the wait minutes moving without a poll', () => {
    renderBoard()
    const canela = screen.getByRole('button', { name: /^Turno 11, Canela/ })
    // Arrived 16:40, server clock 16:58.
    expect(canela).toHaveTextContent('18 min')

    advance(60_000)
    expect(canela).toHaveTextContent('19 min')
    advance(60_000)
    expect(canela).toHaveTextContent('20 min')
  })
})
