import "server-only";
import { VisitStatus, type QueueStatus, type VisitReason } from "@/generated/prisma/enums";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";
import { ROUTES } from "@/lib/routes";
import { describeUnexpectedError } from "../actions/action-result";
import { loadNewConsultation, type NewConsultationLoadResult } from "./new-consultation.loader";

export type VisitInfo = {
  id: string;
  patientId: string;
  entry: { id: string; turnNumber: number; reasons: VisitReason[]; isEmergency: boolean; status: QueueStatus };
};

export type VisitConsultationLoadResult =
  /** The visit already has a consultation: open it (edit while DRAFT, detail once CLOSED). */
  | { kind: "redirect"; href: string }
  /** No consultation yet: the new-consultation screen for this visit. */
  | { kind: "new"; visit: VisitInfo; result: NewConsultationLoadResult }
  /** Missing, malformed or cancelled («Devolver a la cola») visit. */
  | { kind: "not-found" }
  | { kind: "unexpected" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hand-off of «Iniciar atención»: the visit's consultation, or a new one for
 * it. Nothing is written here (a GET can be prefetched); the draft is created
 * on the first save, with the visit id, and the server refuses a second
 * consultation for the same visit. `user` comes from requirePagePermission
 * (consultations:write).
 */
export async function loadVisitConsultation(user: SessionUser, visitId: string): Promise<VisitConsultationLoadResult> {
  if (!UUID.test(visitId)) return { kind: "not-found" };
  try {
    const visit = await prisma.visit.findUnique({
      where: { id: visitId },
      select: {
        id: true,
        status: true,
        patientId: true,
        queueEntry: { select: { id: true, turnNumber: true, reasons: true, isEmergency: true, status: true } },
        consultation: { select: { id: true, status: true, deletedAt: true } },
      },
    });
    if (!visit || visit.status === VisitStatus.CANCELLED) return { kind: "not-found" };
    const consultation = visit.consultation;
    if (consultation && !consultation.deletedAt) {
      return {
        kind: "redirect",
        href: consultation.status === "CLOSED" ? ROUTES.clinical.detail(consultation.id) : ROUTES.clinical.edit(consultation.id),
      };
    }
    const result = await loadNewConsultation(user, visit.patientId);
    return { kind: "new", visit: { id: visit.id, patientId: visit.patientId, entry: visit.queueEntry }, result };
  } catch (error) {
    console.error("[consultations] unexpected error loading the visit's consultation", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
}
