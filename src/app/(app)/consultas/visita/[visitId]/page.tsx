import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import clinical from "@/modules/consultations/components/clinical/clinical.module.scss";
import { PageMessage } from "@/modules/consultations/components/clinical/PageMessage";
import { NewConsultationView } from "@/modules/consultations/components/new-consultation/NewConsultationView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadVisitConsultation } from "@/modules/consultations/loaders/visit-consultation.loader";

export const metadata: Metadata = { title: "Consulta · Veterinaria" };

type VisitConsultationPageProps = { params: Promise<{ visitId: string }> };

/**
 * Target of «Iniciar atención»: opens the visit's consultation, or the
 * new-consultation screen for it. consultations:write is checked first.
 */
export default async function VisitConsultationPage({ params }: VisitConsultationPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.write);
  const { visitId } = await params;
  const loaded = await loadVisitConsultation(user, visitId);
  if (loaded.kind === "redirect") redirect(loaded.href);
  if (loaded.kind === "new") return <NewConsultationView result={loaded.result} patientId={loaded.visit.patientId} visit={loaded.visit} />;
  return (
    <main className={clinical.page}>
      <PageMessage
        urgent
        icon="⚠"
        title={loaded.kind === "not-found" ? "Visita no encontrada" : "No se pudo abrir la consulta"}
        message={
          loaded.kind === "not-found"
            ? "La visita no existe o se devolvió a la cola. Inicia la atención de nuevo desde la cola."
            : "Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración."
        }
        action={{ href: ROUTES.queue, label: "Ir a la cola" }}
      />
    </main>
  );
}
