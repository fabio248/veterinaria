import { Alert, ButtonLink, Card, CardHeader, DescriptionList, PageHeader } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { DetailLoadResult } from "../../loaders/detail.loader";
import type { ConsultationDetail } from "../../types";
import { SOAP_FIELDS, VITAL_SIGN_FIELDS } from "../../ui/clinical-catalog";
import { formatDateTime, formatMeasurement } from "../../ui/format";
import { physicalExamView, unrecordedCatalogSystems } from "../../ui/physical-exam-view";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import styles from "./detail.module.scss";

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
      return <DetailContent consultation={result.consultation} patient={result.patient} canEdit={result.canEdit} />;
  }
}

function DetailContent({ consultation, patient, canEdit }: Omit<Extract<DetailLoadResult, { kind: "ok" }>, "kind">) {
  const closed = consultation.status === "CLOSED";
  return (
    <main className={clinical.page}>
      <PageHeader
        back={{
          href: ROUTES.clinical.history(consultation.patientId),
          label: patient ? `Historial clínico de ${patient.name}` : "Historial clínico del paciente",
        }}
        title={
          <>
            Consulta del <time dateTime={consultation.attendedAt.toISOString()}>{formatDateTime(consultation.attendedAt)}</time>
          </>
        }
      />

      {patient && <PatientClinicalHeaderCard patient={patient} />}

      <Card>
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
          ]}
        />
      </Card>

      <Alert tone="info" icon={closed ? "lock" : "edit"}>
        {closed
          ? "Consulta cerrada: solo lectura. No se puede modificar ni reabrir."
          : "Borrador: la consulta aún no está cerrada y puede completarse."}
      </Alert>

      {canEdit && (
        <ButtonLink href={ROUTES.clinical.edit(consultation.id)} iconStart="edit" className={styles.edit}>
          Editar borrador
        </ButtonLink>
      )}

      <SoapBlock consultation={consultation} />
      <VitalsBlock consultation={consultation} />
      <PhysicalExamBlock stored={consultation.physicalExam} />
    </main>
  );
}

const notRecorded = <span className={styles.empty}>{NOT_RECORDED}</span>;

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

function VitalsBlock({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <Card as="section" aria-labelledby="detalle-vitales">
      <CardHeader titleId="detalle-vitales" title="Signos vitales" />
      <DescriptionList
        empty={notRecorded}
        items={VITAL_SIGN_FIELDS.map(({ key, label, unit, unitName }) => {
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
        })}
      />
    </Card>
  );
}

function PhysicalExamBlock({ stored }: { stored: unknown }) {
  const entries = physicalExamView(stored);
  const unrecorded = unrecordedCatalogSystems(stored);
  return (
    <Card as="section" aria-labelledby="detalle-examen">
      <CardHeader titleId="detalle-examen" title="Examen físico por sistemas" />
      {entries.length === 0 ? (
        <p className={styles.empty}>No se registró examen físico por sistemas.</p>
      ) : (
        <ul className={styles.systems}>
          {entries.map((entry) => (
            <li key={entry.key}>
              <span className={styles.systemName}>
                {entry.label}
                {entry.additional && <span className={styles.empty}> (sistema adicional)</span>}
              </span>
              <span className={styles.systemStatus}>{entry.statusLabel}</span>
              {entry.notes && <span className={styles.systemNotes}>{entry.notes}</span>}
            </li>
          ))}
        </ul>
      )}
      {entries.length > 0 && unrecorded.length > 0 && (
        <p className={styles.empty}>
          {NOT_RECORDED}: {unrecorded.join(", ")}.
        </p>
      )}
    </Card>
  );
}
