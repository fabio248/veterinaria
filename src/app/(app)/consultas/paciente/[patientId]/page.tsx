import type { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ConsultationHistoryView } from "@/modules/consultations/components/history/ConsultationHistoryView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadPatientHistory } from "@/modules/consultations/loaders/history.loader";

export const metadata: Metadata = { title: "Historial clínico · Veterinaria" };

type PatientHistoryPageProps = {
  params: Promise<{ patientId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Clinical history of a patient. consultations:read is checked on the server before any clinical read. */
export default async function PatientHistoryPage({ params, searchParams }: PatientHistoryPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.read);
  const [{ patientId }, query] = await Promise.all([params, searchParams]);
  const result = await loadPatientHistory(user, patientId, query);
  return <ConsultationHistoryView result={result} patientId={patientId} />;
}
