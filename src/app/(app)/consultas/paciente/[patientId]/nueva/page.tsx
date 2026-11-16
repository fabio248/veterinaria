import type { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth/authorize";
import { NewConsultationView } from "@/modules/consultations/components/new-consultation/NewConsultationView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadNewConsultation } from "@/modules/consultations/loaders/new-consultation.loader";

export const metadata: Metadata = { title: "Nueva consulta · Veterinaria" };

type NewConsultationPageProps = { params: Promise<{ patientId: string }> };

/** New draft for a patient. consultations:write is checked on the server before loading anything. */
export default async function NewConsultationPage({ params }: NewConsultationPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.write);
  const { patientId } = await params;
  const result = await loadNewConsultation(user, patientId);
  return <NewConsultationView result={result} patientId={patientId} />;
}
