import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { SpeciesIcon } from '@/components/SpeciesIcon'
import { Card, CardHeader, DescriptionList, PageHeader } from '@/components/ui'
import { ConsultationStatus, PatientSex, QueueStatus } from '@/generated/prisma/enums'
import { SEX_LABEL, SPECIES_LABEL, VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { formatAge } from '@/i18n/es/format'
import { patientRecordCopy as recordText } from '@/i18n/es/patient-record'
import { recordCopy as copy } from '@/i18n/es/queue'
import { ROUTES } from '@/lib/routes'
import { clinicToday } from '@/lib/time/clinic-date'
import { CONSULTATION_PERMISSIONS } from '@/modules/consultations/constants'
import { LatestConsultationCard } from '@/modules/consultations/components/latest/LatestConsultationCard'
import { loadLatestConsultation } from '@/modules/consultations/loaders/latest-consultation.loader'
import { ageInMonths } from '@/modules/patients/age'
import { maskPhone } from '@/modules/people/phone'
import { patientService } from '@/modules/patients/service/patient.service'

import { FileNumberEditor } from './_components/FileNumberEditor'
import { RecordActions } from './_components/RecordActions'
import styles from './paciente.module.scss'

export const metadata: Metadata = {
  title: copy.title,
}

const AUTO_FILE_NUMBER = /^\d{4}-\d+$/

function displayName(person: { firstNames: string; lastNames: string }) {
  return `${person.firstNames} ${person.lastNames}`.trim()
}

/**
 * Hand-off target of «Iniciar atención»: who is being attended, the owner, and (only with
 * consultations:read) the latest consultation. The queue continues from here.
 */
export default async function PatientRecordPage({ params, searchParams }: PageProps<'/pacientes/[pacienteId]'>) {
  const user = await requirePagePermission('patients:read')
  const [{ pacienteId }, { visita }] = await Promise.all([params, searchParams])
  const [summary, latestConsultation] = await Promise.all([
    patientService.getRecordSummary(pacienteId, typeof visita === 'string' ? visita : null),
    // Null without consultations:read, and then nothing clinical is queried.
    loadLatestConsultation(user, pacienteId),
  ])
  if (!summary) notFound()

  const { patient, visit, isToday, isFirstVisit, openEntry } = summary
  const entry = visit?.queueEntry ?? null
  const broughtBy = entry && entry.broughtById !== patient.ownerId ? displayName(entry.broughtBy) : null

  let banner: string
  if (entry?.status === QueueStatus.DONE) {
    banner = copy.attendedToday(entry.turnNumber, entry.attendingBy?.name ?? null)
  } else if (entry) {
    banner = isFirstVisit
      ? AUTO_FILE_NUMBER.test(patient.fileNumber)
        ? copy.firstVisit
        : copy.paperHistory(patient.fileNumber)
      : copy.attending(entry.turnNumber, entry.reasons.map((reason) => VISIT_REASON_LABEL[reason]).join(', '), broughtBy)
  } else {
    banner = copy.preview
  }

  // The clinical record of an open attendance: continue today's draft or start one. Offered to whoever
  // can act on the attendance and write consultations (the create action re-checks both).
  const attendsIt =
    entry?.status === QueueStatus.IN_CONSULTATION && (entry.attendingBy?.id === user.id || can(user, 'queue:supervise'))
  const latest = latestConsultation?.kind === 'ok' ? latestConsultation.latest : null
  const todaysDraft =
    latest?.status === ConsultationStatus.DRAFT && clinicToday(latest.attendedAt) === clinicToday() ? latest : null
  const consultation =
    attendsIt && latestConsultation && can(user, CONSULTATION_PERMISSIONS.write)
      ? todaysDraft
        ? { href: ROUTES.clinical.edit(todaysDraft.id), label: copy.continueDraft, icon: 'edit' as const }
        : { href: ROUTES.clinical.newDraft(patient.id), label: copy.newConsultation, icon: 'plus' as const }
      : null

  const species = patient.speciesOther ?? SPECIES_LABEL[patient.species]
  const age = patient.birthDate
    ? formatAge(ageInMonths(patient.birthDate.toISOString().slice(0, 10), clinicToday()), patient.birthDateEstimated)
    : null

  return (
    <article className={styles.paciente}>
      <PageHeader
        back={{ href: ROUTES.queue, label: copy.backToQueue }}
        media={
          // Decorative: the species is written in the description.
          <span className={styles['paciente__icon']} aria-hidden="true">
            <SpeciesIcon species={patient.species} label={patient.speciesOther ?? undefined} />
          </span>
        }
        eyebrow={<FileNumberEditor patientId={patient.id} fileNumber={patient.fileNumber} />}
        title={patient.name}
        description={patient.breed ? `${species} · ${patient.breed}` : species}
      />

      <DescriptionList
        layout="tiles"
        label={recordText.facts}
        empty={recordText.notRecorded}
        items={[
          { key: 'sex', term: recordText.sex, detail: patient.sex === PatientSex.UNKNOWN ? null : SEX_LABEL[patient.sex] },
          { key: 'age', term: recordText.age, detail: age },
        ]}
      />

      <Card as="section" padding="sm" aria-labelledby="atencion-hoy">
        <CardHeader size="sm" titleId="atencion-hoy" title={recordText.visit} />
        <p className={entry ? styles['paciente__status'] : styles['paciente__status--preview']} role="status">
          {banner}
        </p>
        <RecordActions
          entry={entry ? { id: entry.id, status: entry.status, attendingBy: entry.attendingBy, isToday } : null}
          viewer={{ id: user.id, canSupervise: can(user, 'queue:supervise') }}
          openEntry={openEntry}
          consultation={consultation}
        />
      </Card>

      <Card as="section" padding="sm" aria-labelledby="propietario">
        <CardHeader size="sm" titleId="propietario" title={copy.owner} />
        <DescriptionList
          items={[
            { key: 'name', term: recordText.ownerName, detail: displayName(patient.owner) },
            ...(patient.owner.phone ? [{ key: 'phone', term: recordText.phone, detail: maskPhone(patient.owner.phone) }] : []),
            ...(broughtBy ? [{ key: 'brought', term: recordText.broughtBy, detail: broughtBy }] : []),
          ]}
        />
      </Card>

      {latestConsultation ? <LatestConsultationCard result={latestConsultation} patientId={patient.id} /> : null}
    </article>
  )
}
