import { QueueStatus } from "@/generated/prisma/enums";
import { Alert, BackLink, Card, DescriptionList, PageHeader } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { EditLoadResult } from "../../loaders/edit.loader";
import type { ConsultationDetail } from "../../types";
import { formatDateTime } from "../../ui/format";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import { EditConsultationForm } from "./EditConsultationForm";
import { DynamicFieldsView } from "@/modules/forms/components/DynamicFieldsView";
import { VisitPanel } from "../visit/VisitPanel";
import { retiredKeys } from "@/modules/forms/definition/values";

function ConsultationFacts({ consultation }: { consultation: ConsultationDetail }) {
  return (
    <Card>
      <DescriptionList
        label="Datos de la consulta"
        items={[
          { key: "status", term: "Estado", detail: <ConsultationStatusBadge status={consultation.status} /> },
          {
            key: "attended",
            term: "Fecha de atención",
            detail: <time dateTime={consultation.attendedAt.toISOString()}>{formatDateTime(consultation.attendedAt)}</time>,
          },
          { key: "vet", term: "Veterinario responsable", detail: consultation.veterinarian.name },
        ]}
      />
    </Card>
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
      <main className={`${clinical.page} ${clinical.pageWide}`}>
        <EditConsultationForm
          detail={consultation}
          form={form}
          visit={consultation.visit?.queueEntry.status === QueueStatus.IN_CONSULTATION ? { entryId: consultation.visit.queueEntry.id } : null}
          afterFields={
            retired.length > 0 && fields ? (
              <DynamicFieldsView definition={form!.definition} values={Object.fromEntries(retired.map((key) => [key, fields.values[key]]))} retiredDefinitions={fields.retired} answeredOnly />
            ) : null
          }
          intro={
            <>
              <PageHeader title="Editar borrador" description="Guarda los cambios cuando termines. El veterinario responsable no cambia." />
              {patient && <PatientClinicalHeaderCard patient={patient} />}
              {patient && !patient.active && (
                <Alert tone="info">Paciente desactivado: puedes completar este borrador, pero no registrar consultas nuevas.</Alert>
              )}
              <ConsultationFacts consultation={consultation} />
              {consultation.visit && <VisitPanel visitId={consultation.visit.id} entry={consultation.visit.queueEntry} actions={false} />}
            </>
          }
        />
      </main>
    );
  }

  return (
    <main className={clinical.page}>
      <BackLink href={ROUTES.home}>Inicio</BackLink>
      <PageHeader title="Editar borrador" />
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
