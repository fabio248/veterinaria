import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { can, requirePagePermission } from '@/lib/auth/authorize'
import { DynamicFieldsView } from '@/modules/forms/components/DynamicFieldsView'
import { toUiValues } from '@/modules/forms/definition/ui-values'
import { retiredKeys } from '@/modules/forms/definition/values'
import { loadCurrentForm, loadRecordFields } from '@/modules/forms/service/form-render'
import { PatientProfileForm } from '@/modules/patients/components/PatientProfileForm'
import { SpeciesIcon } from '@/components/SpeciesIcon'
import { Card, CardHeader, DescriptionList, PageHeader } from '@/components/ui'
import { ConsultationStatus, FormScope, PatientSex, QueueStatus } from '@/generated/prisma/enums'
import { SEX_LABEL, SPECIES_LABEL, VISIT_REASON_LABEL } from '@/i18n/es/enums'
import { formatAge } from '@/i18n/es/format'
import { patientRecordCopy as recordText } from '@/i18n/es/patient-record'
import { recordCopy as copy } from '@/i18n/es/queue'
import { patientReportCopy, reportButtonCopy } from '@/i18n/es/reports'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { clinicToday } from '@/lib/time/clinic-date'
import { CONSULTATION_PERMISSIONS } from '@/modules/consultations/constants'
import { LatestConsultationCard } from '@/modules/consultations/components/latest/LatestConsultationCard'
import { loadLatestConsultation } from '@/modules/consultations/loaders/latest-consultation.loader'
import { ageInMonths } from '@/modules/patients/age'
import { maskPhone } from '@/modules/people/phone'
import { patientService } from '@/modules/patients/service/patient.service'
import { PdfDownloadButton } from '@/modules/reports/components/PdfDownloadButton'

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
  // «Datos del paciente» (dynamic expediente): edited with the current form; read with its own version otherwise.
  const canEdit = can(user, 'patients:write')
  const currentForm = await loadCurrentForm(FormScope.PATIENT)
  const fields = await loadRecordFields(FormScope.PATIENT, patient.fieldValues, patient.formVersionId, canEdit ? currentForm?.definition : null)
  const retired = currentForm && canEdit ? retiredKeys(currentForm.definition, fields.values) : []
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
  // The visit's own draft (created at «Iniciar atención»); otherwise, for older visits, today's draft.
  const visitDraft =
    visit?.consultation && !visit.consultation.deletedAt && visit.consultation.status === ConsultationStatus.DRAFT
      ? visit.consultation
      : null
  const todaysDraft =
    visitDraft ??
    (latest?.status === ConsultationStatus.DRAFT && clinicToday(latest.attendedAt) === clinicToday() ? latest : null)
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
        actions={
          // The clinical history is added on the server only with consultations:read.
          <PdfDownloadButton
            path={API_ROUTES.reports.patientRecord(patient.id)}
            label={reportButtonCopy.patientRecord}
            fallbackFileName={patientReportCopy.fileName(patient.fileNumber)}
            size="sm"
          />
        }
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

      {/* «Datos del paciente» (dynamic expediente): autosaved with the current form, or read-only with its own version. */}
      <Card as="section" padding="sm" aria-labelledby="datos-paciente-titulo">
        <CardHeader size="sm" titleId="datos-paciente-titulo" title={copy.profileTitle} />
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
      </Card>

      {latestConsultation ? <LatestConsultationCard result={latestConsultation} patientId={patient.id} /> : null}
    </article>
  )
}
