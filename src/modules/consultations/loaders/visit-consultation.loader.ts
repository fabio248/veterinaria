import "server-only";
import { QueueStatus, VisitStatus, type VisitReason } from "@/generated/prisma/enums";
import { runAudited } from "@/lib/audit/audited";
import type { SessionUser } from "@/lib/auth/types";
import { prisma } from "@/lib/prisma";
import { ROUTES } from "@/lib/routes";
import { describeUnexpectedError } from "../actions/action-result";
import { ensureVisitDraftInTx } from "../service/consultation.service";
import { loadNewConsultation, type NewConsultationLoadResult } from "./new-consultation.loader";

export type VisitInfo = {
  id: string;
  patientId: string;
  entry: { id: string; turnNumber: number; reasons: VisitReason[]; isEmergency: boolean; status: QueueStatus };
};

export type VisitConsultationLoadResult =
  /** The visit already has a consultation: open it (edit while DRAFT, detail once CLOSED). */
  | { kind: "redirect"; href: string }
  /** No consultation and none could be created here (visit not in consultation any more): the new-consultation screen. */
  | { kind: "new"; visit: VisitInfo; result: NewConsultationLoadResult }
  /** Missing, malformed or cancelled («Devolver a la cola») visit. */
  | { kind: "not-found" }
  | { kind: "unexpected" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hand-off of «Iniciar atención»: the visit's consultation. «Iniciar atención»
 * already created its draft; a visit in consultation without one (started
 * before drafts were created there, or by someone who can't write
 * consultations) gets it here, idempotently and audited, so typing never
 * depends on a first save. Only for a visit already in consultation, and it is
 * the same draft «Iniciar atención» creates, so a prefetch of this page writes
 * nothing that wouldn't exist anyway.
 * `user` comes from requirePagePermission (consultations:write).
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
    if (visit.queueEntry.status === QueueStatus.IN_CONSULTATION) {
      const draft = await ensureDraft(user, { id: visit.id, patientId: visit.patientId });
      if (draft) return { kind: "redirect", href: ROUTES.clinical.edit(draft.id) };
    }
    const result = await loadNewConsultation(user, visit.patientId);
    return { kind: "new", visit: { id: visit.id, patientId: visit.patientId, entry: visit.queueEntry }, result };
  } catch (error) {
    console.error("[consultations] unexpected error loading the visit's consultation", describeUnexpectedError(error));
    return { kind: "unexpected" };
  }
}

async function ensureDraft(user: SessionUser, visit: { id: string; patientId: string }) {
  try {
    return await runAudited((tx) => ensureVisitDraftInTx(tx, user, visit));
  } catch (error) {
    // Opened twice at once: the unique visitId let the other request create it.
    const existing = await prisma.consultation.findUnique({ where: { visitId: visit.id }, select: { id: true } });
    if (existing) return existing;
    throw error;
  }
}
