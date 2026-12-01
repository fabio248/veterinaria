import type { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth/authorize";
import { NewConsultationView } from "@/modules/consultations/components/new-consultation/NewConsultationView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadNewConsultation } from "@/modules/consultations/loaders/new-consultation.loader";

export const metadata: Metadata = { title: "Nueva consulta · Veterinaria" };

type NewConsultationPageProps = { params: Promise<{ patientId: string }> };

/**
 * New draft for a patient. consultations:write and consultations:read are
 * checked on the server before loading anything: a write returns the full
 * clinical record, so the service requires both.
 */
export default async function NewConsultationPage({ params }: NewConsultationPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.write);
  await requirePagePermission(CONSULTATION_PERMISSIONS.read);
  const { patientId } = await params;
  const result = await loadNewConsultation(user, patientId);
  return <NewConsultationView result={result} patientId={patientId} />;
}
