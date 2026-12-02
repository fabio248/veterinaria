import "server-only";
import { EMPTY_CLOSING_SNAPSHOT } from "../closing";
import { Prisma } from "@/generated/prisma/client";
import { ConsultationStatus } from "@/generated/prisma/enums";
import { auditedCreate, auditedUpdate, runAudited } from "@/lib/audit/audited";
import { diff } from "@/lib/audit/diff";
import type { AuditedUpdateData, AuditTx } from "@/lib/audit/types";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { CLINICAL_DATA_VERSION, CONSULTATION_PERMISSIONS, CONSULTATION_PREVIEW_LENGTH } from "../constants";
import {
  ConsultationClosedError,
  ConsultationDeactivatedError,
  ConsultationNotFoundError,
  ConsultationPatientInactiveError,
  ConsultationPatientNotFoundError,
  ConsultationStaleVersionError,
  fromAuditError,
} from "../errors";
import { consultationRepository, type LockedConsultation } from "../repository/consultation.repository";
import {
  assertClosable,
  closeConsultationSchema,
  consultationIdSchema,
  createConsultationDraftSchema,
  encodeConsultationCursor,
  listPatientConsultationsSchema,
  parseConsultationInput,
  pickConsultationChanges,
  updateConsultationDraftSchema,
  type ConsultationChanges,
} from "../schema/consultation.schema";
import type {
  ConsultationDetail,
  ConsultationEditableFields,
  ConsultationPage,
  ConsultationSummary,
  ConsultationSummarySource,
} from "../types";

/*
 * Consultation services.
 *
 * `actor` must be the SessionUser returned by requirePermission() /
 * requireUser() / withPermission() for the current request, i.e. built from
 * the server-side session. Never build it from client input: user ids and
 * permissions sent by a client are not a substitute for a session.
 *
 * Every operation checks its permission first, before validating input or
 * touching the database, and throws the shared ForbiddenError (403).
 * Domain errors are ConsultationError subclasses (src/modules/consultations/
 * errors.ts). Unexpected errors (database, Prisma) propagate unchanged, to be
 * turned into a generic 500 by the HTTP layer; they are never disguised as
 * NOT_FOUND. Nothing here logs.
 */

function authorize(actor: SessionUser, permission: PermissionKey): void {
  if (!can(actor, permission)) throw new ForbiddenError(permission);
}

/**
 * Writes return the full clinical record (findDetailInTx), so they need
 * consultations:read as well as consultations:write.
 */
function authorizeWrite(actor: SessionUser): void {
  authorize(actor, CONSULTATION_PERMISSIONS.write);
  authorize(actor, CONSULTATION_PERMISSIONS.read);
}

const graphemes = new Intl.Segmenter("es", { granularity: "grapheme" });

/**
 * Cuts text to a preview by user-perceived characters (graphemes), so a
 * multi-code-point emoji or a decomposed accent is never split. Adds an
 * ellipsis when cut.
 */
function preview(text: string | null): string | null {
  if (!text) return null;
  const characters = Array.from(graphemes.segment(text), ({ segment }) => segment);
  if (characters.length <= CONSULTATION_PREVIEW_LENGTH) return text;
  return `${characters.slice(0, CONSULTATION_PREVIEW_LENGTH).join("").trimEnd()}…`;
}

function toSummary({ chiefComplaint, diagnosis, ...rest }: ConsultationSummarySource): ConsultationSummary {
  return { ...rest, chiefComplaintPreview: preview(chiefComplaint), diagnosisPreview: preview(diagnosis) };
}

/**
 * An active consultation with its clinical fields and responsible
 * veterinarian. Missing and deactivated consultations are both NOT_FOUND.
 * Permission: CONSULTATION_PERMISSIONS.read.
 */
export async function getConsultationById(actor: SessionUser, id: unknown): Promise<ConsultationDetail> {
  authorize(actor, CONSULTATION_PERMISSIONS.read);
  const consultationId = parseConsultationInput(consultationIdSchema, id);

  const consultation = await consultationRepository.findActiveDetail(consultationId);
  if (!consultation) throw new ConsultationNotFoundError(consultationId);
  return consultation;
}

/**
 * A patient's active consultations (DRAFT and CLOSED, optionally filtered by
 * status), newest first by attendedAt then id, keyset-paginated. Deactivated
 * patients' history is readable; a missing patient is PATIENT_NOT_FOUND.
 * Permission: CONSULTATION_PERMISSIONS.read.
 */
export async function listPatientConsultations(actor: SessionUser, input: unknown): Promise<ConsultationPage> {
  authorize(actor, CONSULTATION_PERMISSIONS.read);
  const { patientId, status, cursor, limit } = parseConsultationInput(listPatientConsultationsSchema, input);

  const [patient, rows] = await Promise.all([
    consultationRepository.findPatientState(patientId),
    consultationRepository.listActiveForPatient({ patientId, status, after: cursor, take: limit + 1 }),
  ]);
  if (!patient) throw new ConsultationPatientNotFoundError(patientId);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    rows.length > limit && last
      ? encodeConsultationCursor({ attendedAt: last.attendedAt, id: last.id }, { patientId, status: status ?? null })
      : null;

  return { entries: page.map(toSummary), nextCursor };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
//
// Each write runs in one runAudited transaction: the change and its audit row
// commit together or not at all. Inside it, the row (or the patient, on
// create) is locked first and every decision is taken on that locked state;
// concurrent writers wait for the lock. auditedUpdate then re-checks the
// version under the same lock and increments it exactly once (the PR 1
// trigger also enforces +1 per update). The audit row redacts clinical values
// and patient / veterinarian ids (MODEL_CONFIG in src/lib/audit/audited.ts).

/** Runs an audited write, translating the audited helpers' errors to domain errors. */
async function runConsultationWrite<T>(fn: (tx: AuditTx) => Promise<T>): Promise<T> {
  try {
    return await runAudited(fn);
  } catch (error) {
    throw fromAuditError(error);
  }
}

/**
 * Identity of a consultation: set once on create, never changed afterwards
 * (also enforced by the database trigger consultations_guard_update).
 * Collaborative editing changes updatedById (the actor), never these.
 */
const CONSULTATION_IDENTITY_FIELDS = ["veterinarianId", "patientId", "createdById", "createdAt"] as const;
type ConsultationIdentityField = (typeof CONSULTATION_IDENTITY_FIELDS)[number];

/**
 * What a consultation update may write: the audited update data without the
 * identity fields. `?: never` makes any value that carries one of them a type
 * error, even through a spread or a variable (Omit alone would accept it).
 */
type ConsultationUpdateData = Omit<AuditedUpdateData<"Consultation">, ConsultationIdentityField> & {
  [Field in ConsultationIdentityField]?: never;
};

/**
 * The only path for consultation updates. Rejects identity fields at runtime
 * too (defense in depth for untyped callers), then delegates to auditedUpdate,
 * which records the actor in updatedById and in the audit row.
 */
function updateConsultationRow(
  tx: AuditTx,
  actor: SessionUser,
  id: string,
  data: ConsultationUpdateData,
  expectedVersion: number,
) {
  const identity = CONSULTATION_IDENTITY_FIELDS.filter((field) => Object.hasOwn(data, field));
  if (identity.length > 0) {
    throw new Error(`Consultation identity fields can't be updated: ${identity.join(", ")}.`);
  }
  return auditedUpdate(tx, { actor }, "Consultation", id, data, { expectedVersion });
}

/** Validated changes as Prisma data: a cleared JSON section is SQL NULL (DbNull), never JSON null. */
function toWriteData(changes: ConsultationChanges) {
  const { physicalExam, extraData, ...rest } = changes;
  return {
    ...rest,
    ...(physicalExam !== undefined && {
      physicalExam: physicalExam === null ? Prisma.DbNull : (physicalExam as Prisma.InputJsonValue),
    }),
    ...(extraData !== undefined && {
      extraData: extraData === null ? Prisma.DbNull : (extraData as Prisma.InputJsonValue),
    }),
  };
}

/**
 * The subset of `changes` that differs from what is stored, compared with the
 * audit log's own diff(): null / absent aware, Dates by instant, and JSON
 * sections deeply and independently of key order. Input text is already
 * normalized by the schema (trimmed, blank = null); stored text is compared
 * as-is. Run on the locked row, so the comparison holds for the update.
 */
function effectiveChanges(stored: ConsultationEditableFields, changes: ConsultationChanges): ConsultationChanges {
  const changed = new Set(Object.keys(diff(stored, { ...stored, ...changes })));
  return Object.fromEntries(Object.entries(changes).filter(([field]) => changed.has(field))) as ConsultationChanges;
}

/**
 * Locks the consultation and checks it can be edited at `expectedVersion`:
 * NOT_FOUND, then DEACTIVATED, then CLOSED, then STALE_VERSION. Returns the
 * locked state, which the caller's decision and update are based on.
 */
async function lockEditableDraft(tx: AuditTx, id: string, expectedVersion: number): Promise<LockedConsultation> {
  const row = await consultationRepository.lockForWrite(tx, id);
  if (!row) throw new ConsultationNotFoundError(id);
  if (row.deletedAt) throw new ConsultationDeactivatedError(id);
  if (row.status === ConsultationStatus.CLOSED) throw new ConsultationClosedError(id);
  if (row.version !== expectedVersion) throw new ConsultationStaleVersionError(id, expectedVersion, row.version);
  return row;
}

/**
 * New DRAFT for an active patient. SOAP, vitals and exam may be partial or
 * absent. The responsible veterinarian is the actor; status, version and
 * clinicalDataVersion are set here, never from input.
 * Permission: CONSULTATION_PERMISSIONS.write and .read.
 */
export async function createConsultationDraft(actor: SessionUser, input: unknown): Promise<ConsultationDetail> {
  authorizeWrite(actor);
  const { patientId, ...fields } = parseConsultationInput(createConsultationDraftSchema, input);

  return runConsultationWrite(async (tx) => {
    const patient = await consultationRepository.lockPatientForShare(tx, patientId);
    if (!patient) throw new ConsultationPatientNotFoundError(patientId);
    if (patient.deletedAt) throw new ConsultationPatientInactiveError(patientId);

    const created = await auditedCreate(tx, { actor }, "Consultation", {
      ...toWriteData(pickConsultationChanges(fields)),
      patientId,
      veterinarianId: actor.id,
      status: ConsultationStatus.DRAFT,
      clinicalDataVersion: CLINICAL_DATA_VERSION,
    });
    return consultationRepository.findDetailInTx(tx, created.id);
  });
}

/**
 * New consultation created already CLOSED, for a visit finished in one go
 * («Cerrar consulta» on the new-consultation screen). Same input as a draft;
 * the closing rule is checked on exactly what gets written, before anything
 * is written. One INSERT and one CREATE audit row: never a DRAFT left behind.
 * closedAt comes from the application server's clock, as in closeConsultation.
 * Permission: CONSULTATION_PERMISSIONS.write and .read.
 */
export async function createClosedConsultation(actor: SessionUser, input: unknown): Promise<ConsultationDetail> {
  authorizeWrite(actor);
  const { patientId, ...fields } = parseConsultationInput(createConsultationDraftSchema, input);
  const changes = pickConsultationChanges(fields);
  assertClosable(EMPTY_CLOSING_SNAPSHOT, changes);

  return runConsultationWrite(async (tx) => {
    const patient = await consultationRepository.lockPatientForShare(tx, patientId);
    if (!patient) throw new ConsultationPatientNotFoundError(patientId);
    if (patient.deletedAt) throw new ConsultationPatientInactiveError(patientId);

    const created = await auditedCreate(tx, { actor }, "Consultation", {
      ...toWriteData(changes),
      patientId,
      veterinarianId: actor.id,
      status: ConsultationStatus.CLOSED,
      closedAt: new Date(),
      clinicalDataVersion: CLINICAL_DATA_VERSION,
    });
    return consultationRepository.findDetailInTx(tx, created.id);
  });
}

/**
 * Partial save of an active DRAFT at `expectedVersion`. Absent fields keep
 * their value; null clears a nullable field. Any user with the write
 * permission can edit a draft.
 *
 * State and version are checked first (NOT_FOUND, DEACTIVATED, CLOSED,
 * STALE_VERSION win even when the values are identical). If no sent value
 * differs from the stored one, nothing is written: no UPDATE, no version bump,
 * no audit row; the current detail is returned. auditedUpdate always updates
 * and bumps, so it is only called when there is a real change, and only with
 * the changed fields.
 * Permission: CONSULTATION_PERMISSIONS.write and .read.
 */
export async function updateConsultationDraft(actor: SessionUser, input: unknown): Promise<ConsultationDetail> {
  authorizeWrite(actor);
  const { id, expectedVersion, ...fields } = parseConsultationInput(updateConsultationDraftSchema, input);
  const changes = pickConsultationChanges(fields);

  return runConsultationWrite(async (tx) => {
    await lockEditableDraft(tx, id, expectedVersion);
    const effective = effectiveChanges(await consultationRepository.findEditableFields(tx, id), changes);
    if (Object.keys(effective).length > 0) {
      await updateConsultationRow(tx, actor, id, toWriteData(effective), expectedVersion);
    }
    return consultationRepository.findDetailInTx(tx, id);
  });
}

/**
 * Closes an active DRAFT at `expectedVersion`, optionally saving last changes
 * in the same step. The closing rule (chief complaint, diagnosis and plan not
 * blank; vitals optional) is checked on the locked row merged with the
 * changes, i.e. on exactly what gets written. Closing always changes status,
 * so it always writes once (version + 1), with only the fields that differ.
 * After this the consultation is read-only (enforced by the database).
 *
 * closedAt is `new Date()` on the application server, never input. This is
 * deliberate: Prisma also sets `updatedAt` (@updatedAt) on the application
 * server for the same UPDATE, so closedAt and updatedAt come from the same
 * clock, in that order, milliseconds apart. Only the audit row's createdAt
 * (column default) and the closed-row deactivation stamp (PR 1 trigger) use
 * the database clock; they are separate events and are never compared with
 * closedAt. Switching to PostgreSQL now() would need raw SQL outside
 * auditedUpdate, losing its version check and audit row.
 * Permission: CONSULTATION_PERMISSIONS.write and .read.
 */
export async function closeConsultation(actor: SessionUser, input: unknown): Promise<ConsultationDetail> {
  authorizeWrite(actor);
  const { id, expectedVersion, ...fields } = parseConsultationInput(closeConsultationSchema, input);
  const changes = pickConsultationChanges(fields);

  return runConsultationWrite(async (tx) => {
    await lockEditableDraft(tx, id, expectedVersion);
    const stored = await consultationRepository.findEditableFields(tx, id);
    assertClosable(stored, changes);
    const effective = effectiveChanges(stored, changes);

    await updateConsultationRow(
      tx,
      actor,
      id,
      { ...toWriteData(effective), status: ConsultationStatus.CLOSED, closedAt: new Date() },
      expectedVersion,
    );
    return consultationRepository.findDetailInTx(tx, id);
  });
}
