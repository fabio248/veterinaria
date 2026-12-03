import "server-only";
import { QueueStatus, VisitReason, VisitStatus, type ConsultationStatus } from "@/generated/prisma/enums";
import type { AuditTx } from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";
import type { ConsultationCursor } from "../schema/consultation.schema";
import {
  consultationDetailSelect,
  consultationEditableSelect,
  consultationSummarySourceSelect,
  patientStateSelect,
  type ConsultationDetail,
  type ConsultationEditableFields,
  type ConsultationSummarySource,
  type PatientState,
} from "../types";

/** The state a write needs, read under a row lock. */
export type LockedConsultation = {
  id: string;
  status: ConsultationStatus;
  version: number;
  deletedAt: Date | null;
};

/**
 * Prisma access for the consultation module. No authorization here: the
 * service checks permissions before calling. Writes go through the audited
 * helpers (src/lib/audit), not through this repository; the `tx` methods
 * below run inside the transaction opened by runAudited.
 */
export const consultationRepository = {
  /**
   * Locks the patient row FOR SHARE until the transaction ends, so it can't
   * be deactivated (an UPDATE) between this check and the consultation insert.
   * Read-only on the patients table.
   */
  async lockPatientForShare(tx: AuditTx, patientId: string): Promise<PatientState | null> {
    const rows = await tx.$queryRaw<PatientState[]>`
      SELECT "id", "deletedAt" FROM "patients" WHERE "id" = ${patientId} FOR SHARE`;
    return rows[0] ?? null;
  },

  /**
   * Locks the consultation row FOR UPDATE and returns the state a write is
   * decided on. Concurrent writers wait, so the checks made on this state
   * (status, version) hold for the row that gets updated.
   */
  async lockForWrite(tx: AuditTx, id: string): Promise<LockedConsultation | null> {
    const rows = await tx.$queryRaw<LockedConsultation[]>`
      SELECT "id", "status", "version", "deletedAt"
      FROM "consultations" WHERE "id" = ${id} FOR UPDATE`;
    return rows[0] ?? null;
  },

  /**
   * The patient's visit being attended (in progress, its queue entry in consultation), locked
   * FOR UPDATE so concurrent links to it wait; null when there is none.
   */
  async lockOpenVisit(tx: AuditTx, patientId: string): Promise<string | null> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT v."id" FROM "visits" v
      JOIN "queue_entries" q ON q."id" = v."queueEntryId"
      WHERE v."patientId" = ${patientId} AND v."status" = 'IN_PROGRESS' AND q."status" = 'IN_CONSULTATION'
      ORDER BY v."createdAt" DESC LIMIT 1
      FOR UPDATE OF v`;
    return rows[0]?.id ?? null;
  },

  /** Whether a consultation is already linked to the visit (at most one: unique visitId). */
  async hasVisitConsultation(tx: AuditTx, visitId: string): Promise<boolean> {
    return (await tx.consultation.count({ where: { visitId } })) > 0;
  },

  /** The stored editable fields; call after lockForWrite so they can't change before the update. */
  findEditableFields(tx: AuditTx, id: string): Promise<ConsultationEditableFields> {
    return tx.consultation.findUniqueOrThrow({ where: { id }, select: consultationEditableSelect });
  },

  /** The detail of a row just written in `tx`. */
  findDetailInTx(tx: AuditTx, id: string): Promise<ConsultationDetail> {
    return tx.consultation.findUniqueOrThrow({ where: { id }, select: consultationDetailSelect });
  },

  /**
   * Motivos of the patient's attendance in progress (the arrival's chips, plus «Emergencia» when it
   * came in as one), to prefill a new consultation. Empty when nobody is attending the patient.
   */
  async findOpenVisitReasons(patientId: string): Promise<VisitReason[]> {
    const visit = await prisma.visit.findFirst({
      where: { patientId, status: VisitStatus.IN_PROGRESS, queueEntry: { status: QueueStatus.IN_CONSULTATION } },
      orderBy: { createdAt: "desc" },
      select: { queueEntry: { select: { reasons: true, isEmergency: true } } },
    });
    if (!visit) return [];
    const { reasons, isEmergency } = visit.queueEntry;
    return isEmergency && !reasons.includes(VisitReason.EMERGENCY) ? [VisitReason.EMERGENCY, ...reasons] : reasons;
  },

  /** An active (not deactivated) consultation, or null. */
  findActiveDetail(id: string): Promise<ConsultationDetail | null> {
    return prisma.consultation.findFirst({
      where: { id, deletedAt: null },
      select: consultationDetailSelect,
    });
  },

  /**
   * A patient's active CLOSED consultations with every clinical field (the printed expediente:
   * drafts aren't part of the record yet), newest first like the history. `take` is a technical cap.
   */
  listClosedDetailsForPatient(patientId: string, take: number): Promise<ConsultationDetail[]> {
    return prisma.consultation.findMany({
      where: { patientId, deletedAt: null, status: "CLOSED" },
      orderBy: [{ attendedAt: "desc" }, { id: "desc" }],
      take,
      select: consultationDetailSelect,
    });
  },

  /**
   * Whether the patient exists and is active, deactivated patients included
   * (their history stays readable). Read-only access to the patients table;
   * the patients module's repository hides deactivated rows, so it can't
   * tell "missing" from "deactivated".
   */
  findPatientState(patientId: string): Promise<PatientState | null> {
    return prisma.patient.findUnique({ where: { id: patientId }, select: patientStateSelect });
  },

  /**
   * One page of a patient's active consultations, newest first, using keyset
   * pagination on (attendedAt DESC, id DESC): rows strictly after `after`.
   * Pass `take` = page size + 1 to know whether another page exists.
   */
  listActiveForPatient(params: {
    patientId: string;
    status?: ConsultationStatus;
    after?: ConsultationCursor;
    take: number;
  }): Promise<ConsultationSummarySource[]> {
    const { patientId, status, after, take } = params;
    return prisma.consultation.findMany({
      where: {
        patientId,
        deletedAt: null,
        ...(status && { status }),
        ...(after && {
          OR: [{ attendedAt: { lt: after.attendedAt } }, { attendedAt: after.attendedAt, id: { lt: after.id } }],
        }),
      },
      orderBy: [{ attendedAt: "desc" }, { id: "desc" }],
      take,
      select: consultationSummarySourceSelect,
    });
  },
};
