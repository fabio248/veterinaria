import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { FormScope } from '@/generated/prisma/enums'
import { ROUTES } from '@/lib/routes'
import { DynamicFieldsView } from '@/modules/forms/components/DynamicFieldsView'
import { toUiValues } from '@/modules/forms/definition/ui-values'
import { retiredKeys } from '@/modules/forms/definition/values'
import { loadCurrentForm, loadRecordFields } from '@/modules/forms/service/form-render'
import { PatientProfileForm } from '@/modules/patients/components/PatientProfileForm'
import Link from 'next/link'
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
  const user = await requirePagePermission('patients:read')
  const [{ pacienteId }, { visita }] = await Promise.all([params, searchParams])
  const summary = await patientService.getRecordSummary(pacienteId, typeof visita === 'string' ? visita : null)
  if (!summary) notFound()

  const { patient, visit, isFirstVisit, openEntry } = summary
  // «Datos del paciente» (dynamic expediente): edited with the current form; read with its own version otherwise.
  const canEdit = can(user, 'patients:write')
  const currentForm = await loadCurrentForm(FormScope.PATIENT)
  const fields = await loadRecordFields(FormScope.PATIENT, patient.fieldValues, patient.formVersionId, canEdit ? currentForm?.definition : null)
  const retired = currentForm && canEdit ? retiredKeys(currentForm.definition, fields.values) : []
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

      <section className={styles['paciente__datos']} aria-labelledby="datos-paciente-titulo">
        <h2 id="datos-paciente-titulo" className={styles['paciente__section-title']}>
          {copy.profileTitle}
        </h2>
        {canEdit && currentForm ? (
          <PatientProfileForm
            patientId={patient.id}
            form={currentForm}
            initialValues={toUiValues(currentForm.definition, fields.values)}
            afterFields={
              retired.length > 0 ? (
                <DynamicFieldsView
                  definition={currentForm.definition}
                  values={Object.fromEntries(retired.map((key) => [key, fields.values[key]]))}
                  retiredDefinitions={fields.retired}
                  answeredOnly
                  headingLevel={3}
                />
              ) : null
            }
          />
        ) : (
          <DynamicFieldsView definition={fields.definition} values={fields.values} retiredDefinitions={fields.retired} headingLevel={3} />
        )}
      </section>

      <nav className={styles['paciente__links']} aria-label={copy.linksLabel}>
        {visit && entry?.status === QueueStatus.IN_CONSULTATION ? (
          <Link href={ROUTES.clinical.forVisit(visit.id)} className={styles['paciente__link']}>
            {copy.openConsultation}
          </Link>
        ) : null}
        <Link href={ROUTES.clinical.history(patient.id)} className={styles['paciente__link']}>
          {copy.clinicalHistory}
        </Link>
      </nav>

      <RecordActions
        entryId={entry?.id ?? null}
        isInConsultation={entry?.status === QueueStatus.IN_CONSULTATION}
        openEntry={openEntry}
      />
    </article>
  )
}
