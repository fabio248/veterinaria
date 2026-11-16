import Link from "next/link";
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
      <Link href={ROUTES.clinical.history(consultation.patientId)} className={clinical.back}>
        ← {patient ? `Historial clínico de ${patient.name}` : "Historial clínico del paciente"}
      </Link>

      <div className={clinical.heading}>
        <h1>
          Consulta del <time dateTime={consultation.attendedAt.toISOString()}>{formatDateTime(consultation.attendedAt)}</time>
        </h1>
      </div>

      {patient && <PatientClinicalHeaderCard patient={patient} />}

      <dl className={styles.meta} aria-label="Datos de la consulta">
        <dt>Estado</dt>
        <dd>
          <ConsultationStatusBadge status={consultation.status} />
        </dd>
        <dt>Fecha de atención</dt>
        <dd>{formatDateTime(consultation.attendedAt)}</dd>
        {consultation.closedAt && (
          <>
            <dt>Fecha de cierre</dt>
            <dd>
              <time dateTime={consultation.closedAt.toISOString()}>{formatDateTime(consultation.closedAt)}</time>
            </dd>
          </>
        )}
        <dt>Veterinario responsable</dt>
        <dd>{consultation.veterinarian.name}</dd>
      </dl>

      <p className={clinical.notice}>
        <span aria-hidden="true">{closed ? "🔒" : "✎"}</span>
        {closed
          ? "Consulta cerrada: solo lectura. No se puede modificar ni reabrir."
          : "Borrador: la consulta aún no está cerrada y puede completarse."}
      </p>

      {canEdit && (
        <Link href={ROUTES.clinical.edit(consultation.id)} className={clinical.primaryLink}>
          Editar borrador
        </Link>
      )}

      <SoapBlock consultation={consultation} />
      <VitalsBlock consultation={consultation} />
      <PhysicalExamBlock stored={consultation.physicalExam} />
    </main>
  );
}

function SoapBlock({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <section className={styles.section} aria-labelledby="detalle-soap">
      <h2 id="detalle-soap">Motivo y notas SOAP</h2>
      <dl className={styles.blocks}>
        {SOAP_FIELDS.map(({ key, label }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{consultation[key] ?? <span className={styles.empty}>{NOT_RECORDED}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function VitalsBlock({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <section className={styles.section} aria-labelledby="detalle-vitales">
      <h2 id="detalle-vitales">Signos vitales</h2>
      <dl className={styles.vitals}>
        {VITAL_SIGN_FIELDS.map(({ key, label, unit, unitName }) => {
          const value = consultation[key];
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {value === null ? (
                  <span className={styles.empty}>{NOT_RECORDED}</span>
                ) : (
                  <>
                    {formatMeasurement(value)} <abbr title={unitName}>{unit}</abbr>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function PhysicalExamBlock({ stored }: { stored: unknown }) {
  const entries = physicalExamView(stored);
  const unrecorded = unrecordedCatalogSystems(stored);
  return (
    <section className={styles.section} aria-labelledby="detalle-examen">
      <h2 id="detalle-examen">Examen físico por sistemas</h2>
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
    </section>
  );
}
