import type { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ConsultationDetailView } from "@/modules/consultations/components/detail/ConsultationDetailView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadConsultationDetail } from "@/modules/consultations/loaders/detail.loader";

export const metadata: Metadata = { title: "Consulta · Veterinaria" };

type ConsultationDetailPageProps = { params: Promise<{ consultationId: string }> };

/** Read-only detail of a consultation. consultations:read is checked on the server first. */
export default async function ConsultationDetailPage({ params }: ConsultationDetailPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.read);
  const { consultationId } = await params;
  const result = await loadConsultationDetail(user, consultationId);
  return <ConsultationDetailView result={result} />;
}
