/**
 * Expediente page: patients:read on the server, and the «Última consulta» card only for
 * users with consultations:read (no clinical query at all without it). The patient service,
 * the consultation service and the session are mocked; `can` is the real one.
 */
import { screen, within } from '@testing-library/react'
// Every render gets a fresh QueryClient: the forms and record actions write through useMutation.
import { renderWithQueryClient as render } from '@/test/query-client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PermissionKey, SessionUser } from '@/lib/auth/types'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/session', () => ({ getCurrentUser: async () => null }))
const auth = vi.hoisted(() => ({ requirePagePermission: vi.fn() }))
vi.mock('@/lib/auth/authorize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/authorize')>()),
  requirePagePermission: auth.requirePagePermission,
}))
const nav = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))
vi.mock('next/navigation', () => ({ notFound: nav.notFound, redirect: vi.fn(), useRouter: () => ({ push: vi.fn() }) }))
const patients = vi.hoisted(() => ({ getRecordSummary: vi.fn() }))
vi.mock('@/modules/patients/service/patient.service', () => ({ patientService: { getRecordSummary: patients.getRecordSummary } }))
const consultations = vi.hoisted(() => ({ listPatientConsultations: vi.fn() }))
vi.mock('@/modules/consultations/service/consultation.service', () => ({ listPatientConsultations: consultations.listPatientConsultations }))
// Client components with their own mutations; not under test here.
vi.mock('./_components/RecordActions', () => ({ RecordActions: () => null }))
vi.mock('./_components/FileNumberEditor', () => ({ FileNumberEditor: ({ fileNumber }: { fileNumber: string }) => <span>Expediente {fileNumber}</span> }))

const { default: PatientRecordPage } = await import('./page')

const PATIENT = '3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f'
const CONSULTATION = 'c3000000-0000-4000-8000-000000000003'

function userWith(...permissions: PermissionKey[]): SessionUser {
  return { id: 'u1', name: 'Recepción', email: 'r@test.invalid', active: true, role: { key: 'x', name: 'X' }, permissions }
}

const summary = {
  patient: {
    id: PATIENT,
    fileNumber: '2026-3',
    name: 'Canela',
    species: 'DOG',
    speciesOther: null,
    breed: 'Mestiza',
    sex: 'FEMALE',
    birthDate: null,
    birthDateEstimated: false,
    ownerId: 'o1',
    owner: { firstNames: 'Prueba', lastNames: 'Propietaria', phone: '70001234' },
  },
  visit: null,
  isFirstVisit: false,
  openEntry: null,
}

const render$ = async () =>
  render(await PatientRecordPage({ params: Promise.resolve({ pacienteId: PATIENT }), searchParams: Promise.resolve({}) } as never))

beforeEach(() => {
  vi.clearAllMocks()
  patients.getRecordSummary.mockResolvedValue(summary)
  consultations.listPatientConsultations.mockResolvedValue({
    entries: [
      {
        id: CONSULTATION,
        status: 'CLOSED',
        version: 3,
        attendedAt: new Date('2026-11-24T16:40:00.000Z'),
        closedAt: new Date('2026-11-24T17:20:00.000Z'),
        veterinarian: { id: 'vet-a', name: 'Dra. A' },
        chiefComplaintPreview: 'Control posvacunación',
        diagnosisPreview: 'Clínicamente sana',
      },
    ],
    nextCursor: null,
  })
})

describe('expediente', () => {
  it('checks patients:read and shows the identity, facts and owner', async () => {
    auth.requirePagePermission.mockResolvedValue(userWith('patients:read'))
    await render$()
    expect(auth.requirePagePermission).toHaveBeenCalledWith('patients:read')
    expect(screen.getByRole('heading', { level: 1, name: 'Canela' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a la cola' })).toHaveAttribute('href', '/cola')
    const facts = screen.getByLabelText('Datos del paciente')
    expect(facts).toHaveTextContent('SexoHembra')
    expect(facts).toHaveTextContent('EdadNo registrado')
    expect(screen.getByRole('region', { name: 'Propietario' })).toHaveTextContent('Prueba Propietaria')
  })

  it('without consultations:read: no «Última consulta» card and no clinical query', async () => {
    auth.requirePagePermission.mockResolvedValue(userWith('patients:read', 'patients:write', 'queue:manage'))
    await render$()
    expect(screen.queryByRole('region', { name: 'Última consulta' })).not.toBeInTheDocument()
    expect(consultations.listPatientConsultations).not.toHaveBeenCalled()
    expect(document.body).not.toHaveTextContent('Control posvacunación')
  })

  it('with consultations:read: the latest consultation with status text and links to detail and history', async () => {
    const vet = userWith('patients:read', 'consultations:read')
    auth.requirePagePermission.mockResolvedValue(vet)
    await render$()
    expect(consultations.listPatientConsultations).toHaveBeenCalledWith(vet, { patientId: PATIENT, limit: 1 })
    const card = screen.getByRole('region', { name: 'Última consulta' })
    expect(card).toHaveTextContent('Cerrada')
    expect(card).toHaveTextContent('Control posvacunación')
    expect(card).toHaveTextContent('Clínicamente sana')
    expect(card).toHaveTextContent('Dra. A')
    expect(within(card).getByText('Cerrada').querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(within(card).getByRole('link', { name: 'Ver consulta' })).toHaveAttribute('href', `/consultas/${CONSULTATION}`)
    expect(within(card).getByRole('link', { name: 'Ver historial clínico' })).toHaveAttribute('href', `/consultas/paciente/${PATIENT}`)
  })

  it('with consultations:read and no consultations yet: says so and links to the history', async () => {
    auth.requirePagePermission.mockResolvedValue(userWith('patients:read', 'consultations:read'))
    consultations.listPatientConsultations.mockResolvedValue({ entries: [], nextCursor: null })
    await render$()
    const card = screen.getByRole('region', { name: 'Última consulta' })
    expect(card).toHaveTextContent('Este paciente aún no tiene consultas registradas.')
    expect(within(card).queryByRole('link', { name: 'Ver consulta' })).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Ver historial clínico' })).toBeInTheDocument()
  })

  it('a missing patient is a 404', async () => {
    auth.requirePagePermission.mockResolvedValue(userWith('patients:read'))
    patients.getRecordSummary.mockResolvedValue(null)
    await expect(render$()).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
