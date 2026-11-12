import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requirePagePermission } from '@/lib/auth/authorize'
import { SpeciesIcon } from '@/components/SpeciesIcon'
import { QueueStatus } from '@/generated/prisma/enums'
import { SPECIES_LABEL, VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { recordCopy as copy } from '@/i18n/es/queue'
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
 * Hand-off target of «Iniciar atención». Placeholder until the consultation workstream
 * builds the clinical record: it shows who is being attended and lets the queue continue.
 */
export default async function PatientRecordPage({ params, searchParams }: PageProps<'/pacientes/[pacienteId]'>) {
  await requirePagePermission('patients:read')
  const [{ pacienteId }, { visita }] = await Promise.all([params, searchParams])
  const summary = await patientService.getRecordSummary(pacienteId, typeof visita === 'string' ? visita : null)
  if (!summary) notFound()

  const { patient, visit, isFirstVisit, openEntry } = summary
  const entry = visit?.queueEntry ?? null
  const broughtBy = entry && entry.broughtById !== patient.ownerId ? displayName(entry.broughtBy) : null

  let banner: string
  if (entry) {
    banner = isFirstVisit
      ? AUTO_FILE_NUMBER.test(patient.fileNumber)
        ? copy.firstVisit
        : copy.paperHistory(patient.fileNumber)
      : copy.attending(entry.turnNumber, entry.reasons.map((reason) => VISIT_REASON_LABEL[reason]).join(', '), broughtBy)
  } else {
    banner = copy.preview
  }

  return (
    <article className={styles.paciente}>
      <header className={styles['paciente__header']}>
        <span className={styles['paciente__icon']}>
          <SpeciesIcon species={patient.species} label={patient.speciesOther ?? undefined} />
        </span>
        <div>
          <FileNumberEditor patientId={patient.id} fileNumber={patient.fileNumber} />
          <h1 className={styles['paciente__name']}>{patient.name}</h1>
          <p className={styles['paciente__meta']}>
            {patient.speciesOther ?? SPECIES_LABEL[patient.species]}
            {patient.breed ? ` · ${patient.breed}` : ''}
          </p>
        </div>
      </header>

      <p className={`${styles['paciente__banner']} ${entry ? '' : styles['paciente__banner--preview']}`} role="status">
        {banner}
      </p>

      <dl className={styles['paciente__owner']}>
        <dt>{copy.owner}</dt>
        <dd>
          {displayName(patient.owner)}
          {patient.owner.phone ? ` · ${maskPhone(patient.owner.phone)}` : ''}
        </dd>
      </dl>

      <section className={styles['paciente__placeholder']}>{copy.consultationPlaceholder}</section>

      <RecordActions
        entryId={entry?.id ?? null}
        isInConsultation={entry?.status === QueueStatus.IN_CONSULTATION}
        openEntry={openEntry}
      />
    </article>
  )
}
