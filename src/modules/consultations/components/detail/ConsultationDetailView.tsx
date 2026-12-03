import { Alert, BackLink, ButtonLink, Card, CardHeader, DescriptionList, Icon, PageHeader, PageSection } from "@/components/ui";
import { API_ROUTES, ROUTES } from "@/lib/routes";
import { consultationReportCopy, reportButtonCopy } from "@/i18n/es/reports";
import { PdfDownloadButton } from "@/modules/reports/components/PdfDownloadButton";
import { PHYSICAL_EXAM_STATUS } from "../../constants";
import type { DetailLoadResult } from "../../loaders/detail.loader";
import type { ConsultationDetail } from "../../types";
import { DEHYDRATION_LABEL, MUCOUS_MEMBRANE_LABEL, VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { FOLLOW_UP_LABEL, PHYSICAL_EXAM_SYSTEMS, PREVENTIVE_FIELDS, SOAP_FIELDS, VITAL_SIGN_FIELDS } from "../../ui/clinical-catalog";
import { formatDateTime, formatMeasurement } from "../../ui/format";
import { physicalExamView, unrecordedCatalogSystems, type PhysicalExamViewEntry } from "../../ui/physical-exam-view";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import styles from "./detail.module.scss";
import { DynamicFieldsView } from "@/modules/forms/components/DynamicFieldsView";
import type { RecordFieldsData } from "@/modules/forms/service/form-render";

const NOT_RECORDED = "Sin registrar";

/**
 * Read-only consultation detail for every load result. Server component.
 * Shows SOAP, vital signs with units, the recorded physical exam (catalog
 * systems and any additional stored system), dates, status and the original
 * responsible veterinarian. No internal ids are printed and nothing here is
 * editable; closed consultations offer no edit or reopen action.
 */
export function ConsultationDetailView({ result }: { result: DetailLoadResult }) {
  switch (result.kind) {
    case "forbidden":
      return (
        <main className={clinical.page}>
          <PageMessage urgent icon="⛔" title="Acceso denegado" message="No tienes permiso para ver esta consulta." action={{ href: ROUTES.home, label: "Volver al inicio" }} />
        </main>
      );
    case "not-found":
      return (
        <main className={clinical.page}>
          <PageMessage
            urgent
            icon="⚠"
            title="Consulta no encontrada"
            message="La consulta no existe, fue desactivada o el enlace no es válido."
            action={{ href: ROUTES.home, label: "Volver al inicio" }}
          />
        </main>
      );
    case "unexpected":
      return (
        <main className={clinical.page}>
          <PageMessage
            urgent
            icon="✖"
            title="No se pudo cargar la consulta"
            message="Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración."
          />
        </main>
      );
    case "ok":
      return <DetailContent consultation={result.consultation} patient={result.patient} canEdit={result.canEdit} fields={result.fields} />;
  }
}

function DetailContent({ consultation, patient, canEdit, fields }: Omit<Extract<DetailLoadResult, { kind: "ok" }>, "kind">) {
  const closed = consultation.status === "CLOSED";
  return (
    <main className={clinical.page}>
      <BackLink href={ROUTES.clinical.history(consultation.patientId)}>
        {patient ? `Historial clínico de ${patient.name}` : "Historial clínico del paciente"}
      </BackLink>
      {patient && <PatientClinicalHeaderCard patient={patient} />}
      <PageHeader
        title={
          <>
            Consulta del <time dateTime={consultation.attendedAt.toISOString()}>{formatDateTime(consultation.attendedAt)}</time>
          </>
        }
        actions={
          <>
            {canEdit ? (
              <ButtonLink href={ROUTES.clinical.edit(consultation.id)} iconStart="edit">
                Editar borrador
              </ButtonLink>
            ) : null}
            {/* Only closed consultations are printed (the report route refuses drafts too). */}
            {consultation.status === "CLOSED" ? (
              <PdfDownloadButton
                path={API_ROUTES.reports.consultation(consultation.id)}
                label={reportButtonCopy.consultation}
                fallbackFileName={consultationReportCopy.fileName(null, consultation.attendedAt.toISOString().slice(0, 10))}
                icon="print"
              />
            ) : null}
          </>
        }
      />

      <Card padding="sm">
        <DescriptionList
          label="Datos de la consulta"
          items={[
            { key: "status", term: "Estado", detail: <ConsultationStatusBadge status={consultation.status} /> },
            { key: "attended", term: "Fecha de atención", detail: formatDateTime(consultation.attendedAt) },
            ...(consultation.closedAt
              ? [
                  {
                    key: "closed",
                    term: "Fecha de cierre",
                    detail: <time dateTime={consultation.closedAt.toISOString()}>{formatDateTime(consultation.closedAt)}</time>,
                  },
                ]
              : []),
            { key: "vet", term: "Veterinario responsable", detail: consultation.veterinarian.name },
            {
              key: "reasons",
              term: "Motivo de la visita",
              detail: consultation.reasons.length > 0 ? consultation.reasons.map((reason) => VISIT_REASON_LABEL[reason]).join(", ") : NOT_RECORDED,
            },
          ]}
        />
      </Card>

      <Alert tone="info" icon={closed ? "lock" : "edit"}>
        {closed
          ? "Consulta cerrada: solo lectura. No se puede modificar ni reabrir."
          : "Borrador: la consulta aún no está cerrada y puede completarse."}
      </Alert>

      <VitalsBlock consultation={consultation} />
      <PreventiveBlock consultation={consultation} />
      <SoapBlock consultation={consultation} />
      <PhysicalExamBlock stored={consultation.physicalExam} />
      {fields && <ConfigurableFieldsBlock fields={fields} />}
      <LegacyExtraDataBlock stored={consultation.extraData} />
    </main>
  );
}

const notRecorded = <span className={styles.empty}>{NOT_RECORDED}</span>;

const dateOnly = new Intl.DateTimeFormat("es-SV", { dateStyle: "long", timeZone: "UTC" });

/** Vaccines, antiparasitic and the follow-up date: shown only when something was recorded. */
function PreventiveBlock({ consultation }: { consultation: ConsultationDetail }) {
  const { vaccines, antiparasitic, followUpDate } = consultation;
  if (!vaccines && !antiparasitic && !followUpDate) return null;
  return (
    <Card as="section" aria-labelledby="detalle-aplicaciones">
      <CardHeader titleId="detalle-aplicaciones" title="Aplicaciones y seguimiento" />
      <DescriptionList
        layout="single"
        empty={notRecorded}
        items={[
          { key: "vaccines", term: PREVENTIVE_FIELDS.vaccines.label, detail: vaccines },
          { key: "antiparasitic", term: PREVENTIVE_FIELDS.antiparasitic.label, detail: antiparasitic },
          {
            key: "followUp",
            term: FOLLOW_UP_LABEL,
            detail: followUpDate ? <time dateTime={followUpDate.toISOString().slice(0, 10)}>{dateOnly.format(followUpDate)}</time> : null,
          },
        ]}
      />
    </Card>
  );
}

function SoapBlock({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <Card as="section" aria-labelledby="detalle-soap">
      <CardHeader titleId="detalle-soap" title="Motivo y notas SOAP" />
      <DescriptionList
        layout="single"
        empty={notRecorded}
        items={SOAP_FIELDS.map(({ key, label }) => ({ key, term: label, detail: consultation[key] }))}
      />
    </Card>
  );
}

/**
 * Vital signs as compact tiles. Values are never flagged here: the app has no
 * reference ranges by species (VITAL_SIGN_FIELDS has units only), and a range
 * shown without one would be invented. DescriptionList's `alert` is ready for
 * when ranges exist.
 */
function VitalsBlock({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <PageSection title="Signos vitales">
      <DescriptionList
        layout="tiles"
        empty={notRecorded}
        items={[
          ...VITAL_SIGN_FIELDS.map(({ key, label, unit, unitName }) => {
            const value = consultation[key];
            return {
              key,
              term: label,
              detail:
                value === null ? null : (
                  <>
                    {formatMeasurement(value)} <abbr title={unitName}>{unit}</abbr>
                  </>
                ),
            };
          }),
          {
            key: "mucousMembranes",
            term: "Mucosas",
            detail: consultation.mucousMembranes ? MUCOUS_MEMBRANE_LABEL[consultation.mucousMembranes] : null,
          },
          {
            key: "dehydration",
            term: "Deshidratación",
            detail: consultation.dehydration ? DEHYDRATION_LABEL[consultation.dehydration] : null,
          },
        ]}
      />
    </PageSection>
  );
}

/** «Anormal» is a finding that needs attention: warning tone with icon and its text, never color alone. */
function ExamEntry({ entry }: { entry: PhysicalExamViewEntry }) {
  const abnormal = entry.status === PHYSICAL_EXAM_STATUS.ABNORMAL;
  return (
    <li className={abnormal ? styles.systemAbnormal : styles.system}>
      {abnormal && <Icon name="warning" className={styles.systemIcon} />}
      <span className={styles.systemName}>
        {entry.label}
        {entry.additional && <span className={styles.empty}> (sistema adicional)</span>}
      </span>
      <span className={entry.status === PHYSICAL_EXAM_STATUS.NORMAL || abnormal ? styles.systemStatus : styles.systemStatusMuted}>{entry.statusLabel}</span>
      {entry.notes && <span className={styles.systemNotes}>{entry.notes}</span>}
    </li>
  );
}

function PhysicalExamBlock({ stored }: { stored: unknown }) {
  const entries = physicalExamView(stored);
  const unrecorded = unrecordedCatalogSystems(stored);
  const recorded = PHYSICAL_EXAM_SYSTEMS.length - unrecorded.length;
  return (
    <PageSection title="Examen físico por sistemas" meta={entries.length > 0 ? `${recorded} de ${PHYSICAL_EXAM_SYSTEMS.length} sistemas registrados` : undefined}>
      {entries.length === 0 ? (
        <p className={styles.empty}>No se registró examen físico por sistemas.</p>
      ) : (
        <Card padding="none">
          <ul className={styles.systems}>
            {entries.map((entry) => (
              <ExamEntry key={entry.key} entry={entry} />
            ))}
          </ul>
        </Card>
      )}
      {entries.length > 0 && unrecorded.length > 0 && (
        <p className={styles.empty}>
          {NOT_RECORDED}: {unrecorded.join(", ")}.
        </p>
      )}
    </PageSection>
  );
}

/** Configurable fields, with the labels and options of the form version they were captured with. */
function ConfigurableFieldsBlock({ fields }: { fields: RecordFieldsData }) {
  if (!fields.definition && Object.keys(fields.values).length === 0) return null;
  return (
    <Card as="section" aria-labelledby="detalle-formulario">
      <CardHeader titleId="detalle-formulario" title="Otros datos de la consulta" />
      {Object.keys(fields.values).length === 0 ? (
        notRecorded
      ) : (
        <DynamicFieldsView definition={fields.definition} values={fields.values} retiredDefinitions={fields.retired} answeredOnly headingLevel={3} />
      )}
    </Card>
  );
}

/** `extraData` is deprecated (dynamic expediente); values written before are still shown, never dropped. */
function LegacyExtraDataBlock({ stored }: { stored: unknown }) {
  if (stored === null || typeof stored !== "object" || Array.isArray(stored) || Object.keys(stored).length === 0) return null;
  return (
    <Card as="section" aria-labelledby="detalle-legado">
      <CardHeader titleId="detalle-legado" title="Datos clínicos adicionales (formato anterior)" />
      <DescriptionList
        layout="single"
        items={Object.entries(stored as Record<string, unknown>).map(([key, value]) => ({
          key,
          term: key,
          detail: typeof value === "string" ? value : JSON.stringify(value),
        }))}
      />
    </Card>
  );
}
