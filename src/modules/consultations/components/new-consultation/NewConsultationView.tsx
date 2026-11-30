import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import type { NewConsultationLoadResult } from "../../loaders/new-consultation.loader";
import clinical from "../clinical/clinical.module.scss";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import { NewConsultationForm } from "./NewConsultationForm";
import type { VisitInfo } from "../../loaders/visit-consultation.loader";
import { VisitPanel } from "../visit/VisitPanel";

function Heading() {
  return (
    <div className={clinical.heading}>
      <h1>Nueva consulta</h1>
      <p className={clinical.muted}>Quedarás como veterinario responsable. Puedes guardar el borrador incompleto y completarlo después.</p>
    </div>
  );
}

/**
 * New-consultation screen for every load result. Server component; only an
 * active patient gets the (client) form. With the form, the back link is
 * rendered by the form itself so it can ask before discarding unsaved data;
 * the heading and patient card stay server-rendered (passed as `intro`).
 */
export function NewConsultationView({ result, patientId, visit }: { result: NewConsultationLoadResult; patientId: string; visit?: VisitInfo }) {
  if (result.kind === "ok") {
    return (
      <main className={clinical.page}>
        <NewConsultationForm
          patientId={result.patient.id}
          form={result.form}
          visitId={visit?.id}
          intro={
            <>
              <Heading />
              <PatientClinicalHeaderCard patient={result.patient} />
              {visit && <VisitPanel visitId={visit.id} entry={visit.entry} />}
            </>
          }
        />
      </main>
    );
  }
  return (
    <main className={clinical.page}>
      <Link href={ROUTES.clinical.history(patientId)} className={clinical.back}>
        ← Historial clínico
      </Link>
      <Heading />
      <NewConsultationMessage result={result} patientId={patientId} />
    </main>
  );
}

function NewConsultationMessage({ result, patientId }: { result: Exclude<NewConsultationLoadResult, { kind: "ok" }>; patientId: string }) {
  switch (result.kind) {
    case "inactive":
      return (
        <>
          <PatientClinicalHeaderCard patient={result.patient} />
          <PageMessage
            urgent
            icon="⚠"
            title="Paciente desactivado"
            message="No se pueden registrar consultas nuevas para un paciente desactivado. Su historial sigue disponible."
            action={{ href: ROUTES.clinical.history(result.patient.id), label: "Ver historial clínico" }}
          />
        </>
      );
    case "forbidden":
      return (
        <PageMessage
          urgent
          icon="⛔"
          title="Acceso denegado"
          message="No tienes permiso para ver los datos de este paciente."
          action={{ href: ROUTES.home, label: "Volver al inicio" }}
        />
      );
    case "patient-not-found":
      return (
        <PageMessage
          urgent
          icon="⚠"
          title="Paciente no encontrado"
          message="El paciente no existe o el enlace no es válido."
          action={{ href: ROUTES.home, label: "Volver al inicio" }}
        />
      );
    case "unexpected":
      return (
        <PageMessage
          urgent
          icon="✖"
          title="No se pudo preparar la consulta"
          message="Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración."
          action={{ href: ROUTES.clinical.newDraft(patientId), label: "Reintentar" }}
        />
      );
  }
}
