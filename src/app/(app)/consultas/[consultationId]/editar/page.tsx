import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { EditConsultationView } from "@/modules/consultations/components/edit-consultation/EditConsultationView";
import { CONSULTATION_PERMISSIONS } from "@/modules/consultations/constants";
import { loadConsultationEdit } from "@/modules/consultations/loaders/edit.loader";

export const metadata: Metadata = { title: "Editar borrador · Veterinaria" };

type EditConsultationPageProps = { params: Promise<{ consultationId: string }> };

/**
 * Edit a DRAFT. consultations:write and consultations:read are checked on the
 * server before loading (the service requires both to write); a CLOSED
 * consultation is read-only and goes to its detail instead.
 */
export default async function EditConsultationPage({ params }: EditConsultationPageProps) {
  const user = await requirePagePermission(CONSULTATION_PERMISSIONS.write);
  await requirePagePermission(CONSULTATION_PERMISSIONS.read);
  const { consultationId } = await params;
  const result = await loadConsultationEdit(user, consultationId);
  if (result.kind === "closed") redirect(ROUTES.clinical.detail(result.consultationId));
  return <EditConsultationView result={result} />;
}
