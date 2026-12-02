import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requirePagePermission } from '@/lib/auth/authorize'
import { attachCopy } from '@/i18n/es/arrival'
import { maskPhone } from '@/modules/people/phone'
import { patientService } from '@/modules/patients/service/patient.service'
import { queueService } from '@/modules/queue/service/queue.service'

import { AttachForm } from '../../_components/AttachForm'

export const metadata: Metadata = {
  title: attachCopy.title,
}

function displayName(person: { firstNames: string; lastNames: string }) {
  return `${person.firstNames} ${person.lastNames}`.trim()
}

export default async function AttachPatientPage({ params }: PageProps<'/llegada/paciente/[pacienteId]'>) {
  await requirePagePermission('queue:manage')
  const { pacienteId } = await params
  const [summary, activeEntries] = await Promise.all([
    patientService.getArrivalSummary(pacienteId),
    queueService.activeEntriesToday(pacienteId),
  ])
  if (!summary) notFound()

  const { patient, companions } = summary
  return (
    <AttachForm
      patient={{
        id: patient.id,
        name: patient.name,
        fileNumber: patient.fileNumber,
        species: patient.species,
        speciesOther: patient.speciesOther,
        sex: patient.sex,
        breed: patient.breed,
        birthDate: patient.birthDate ? patient.birthDate.toISOString().slice(0, 10) : null,
        birthDateEstimated: patient.birthDateEstimated,
      }}
      owner={{
        displayName: displayName(patient.owner),
        phoneMasked: patient.owner.phone ? maskPhone(patient.owner.phone) : null,
      }}
      companions={companions.map((person) => ({ id: person.id, displayName: displayName(person) }))}
      activeEntries={activeEntries}
    />
  )
}
