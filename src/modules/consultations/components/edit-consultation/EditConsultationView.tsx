import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import type { EditLoadResult } from "../../loaders/edit.loader";
import type { ConsultationDetail } from "../../types";
import { formatDateTime } from "../../ui/format";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import detail from "../detail/detail.module.scss";
import { EditConsultationForm } from "./EditConsultationForm";
import { DynamicFieldsView } from "@/modules/forms/components/DynamicFieldsView";
import { VisitPanel } from "../visit/VisitPanel";
import { retiredKeys } from "@/modules/forms/definition/values";

function ConsultationFacts({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <dl className={detail.meta} aria-label="Datos de la consulta">
      <dt>Estado</dt>
      <dd>
        <ConsultationStatusBadge status={consultation.status} />
      </dd>
      <dt>Fecha de atención</dt>
      <dd>
        <time dateTime={consultation.attendedAt.toISOString()}>{formatDateTime(consultation.attendedAt)}</time>
      </dd>
      <dt>Veterinario responsable</dt>
      <dd>{consultation.veterinarian.name}</dd>
    </dl>
  );
}

/**
 * Edit screen for every load result. Server component; only a DRAFT gets the
 * (client) form, which renders the guarded back link itself. CLOSED never
 * reaches this view (the page redirects to the read-only detail).
 */
export function EditConsultationView({ result }: { result: Exclude<EditLoadResult, { kind: "closed" }> }) {
  if (result.kind === "ok") {
    const { consultation, patient, form, fields } = result;
    // Values of fields retired from the current form: kept, shown read-only, never sent.
    const retired = form && fields ? retiredKeys(form.definition, fields.values) : [];
    return (
      <main className={clinical.page}>
        <EditConsultationForm
          detail={consultation}
          form={form}
          afterFields={
            retired.length > 0 && fields ? (
              <DynamicFieldsView definition={form!.definition} values={Object.fromEntries(retired.map((key) => [key, fields.values[key]]))} retiredDefinitions={fields.retired} answeredOnly />
            ) : null
          }
          intro={
            <>
              <div className={clinical.heading}>
                <h1>Editar borrador</h1>
                <p className={clinical.muted}>Guarda los cambios cuando termines. El veterinario responsable no cambia.</p>
              </div>
              {patient && <PatientClinicalHeaderCard patient={patient} />}
              {patient && !patient.active && (
                <p className={clinical.notice}>
                  <span aria-hidden="true">ℹ</span>
                  Paciente desactivado: puedes completar este borrador, pero no registrar consultas nuevas.
                </p>
              )}
              <ConsultationFacts consultation={consultation} />
              {consultation.visit && <VisitPanel visitId={consultation.visit.id} entry={consultation.visit.queueEntry} />}
            </>
          }
        />
      </main>
    );
  }

  return (
    <main className={clinical.page}>
      <Link href={ROUTES.home} className={clinical.back}>
        ← Inicio
      </Link>
      <div className={clinical.heading}>
        <h1>Editar borrador</h1>
      </div>
      {result.kind === "forbidden" ? (
        <PageMessage urgent icon="⛔" title="Acceso denegado" message="No tienes permiso para editar esta consulta." action={{ href: ROUTES.home, label: "Volver al inicio" }} />
      ) : result.kind === "not-found" ? (
        <PageMessage
          urgent
          icon="⚠"
          title="Consulta no encontrada"
          message="La consulta no existe, fue desactivada o el enlace no es válido."
          action={{ href: ROUTES.home, label: "Volver al inicio" }}
        />
      ) : (
        <PageMessage
          urgent
          icon="✖"
          title="No se pudo cargar la consulta"
          message="Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración."
        />
      )}
    </main>
  );
}
