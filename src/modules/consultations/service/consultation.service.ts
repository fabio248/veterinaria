import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { ConsultationStatus, FormScope, VisitReason, VisitStatus } from "@/generated/prisma/enums";
import { z } from "zod";
import { auditedCreate, auditedUpdate, runAudited } from "@/lib/audit/audited";
import { diff } from "@/lib/audit/diff";
import type { AuditedUpdateData, AuditTx } from "@/lib/audit/types";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import {
  asFieldValues,
  mergeFieldValues,
  missingRequired,
  missingRequiredErrors,
  validateFieldValuesPatch,
  type FieldValues,
} from "@/modules/forms/definition/values";
import { resolvePublishedVersion } from "@/modules/forms/service/form.service";
import type { FormVersionView } from "@/modules/forms/types";
import { setEntryReasons } from "@/modules/queue/service/entry-reasons";
import { CLINICAL_DATA_VERSION, CONSULTATION_PERMISSIONS, CONSULTATION_PREVIEW_LENGTH } from "../constants";
import {
  ConsultationClosedError,
  ConsultationDeactivatedError,
  ConsultationNotFoundError,
  ConsultationPatientInactiveError,
  ConsultationPatientNotFoundError,
  ConsultationStaleVersionError,
  ConsultationValidationError,
  ConsultationVisitNotFoundError,
  ConsultationVisitTakenError,
  fromAuditError,
} from "../errors";
import { consultationRepository, type LockedConsultation } from "../repository/consultation.repository";
import {
  assertClosable,
  closeConsultationSchema,
  closingFieldErrors,
  consultationIdSchema,
  createConsultationDraftSchema,
  encodeConsultationCursor,
  listPatientConsultationsSchema,
  parseConsultationInput,
  pickConsultationChanges,
  updateConsultationDraftSchema,
  type ConsultationChanges,
} from "../schema/consultation.schema";
import { SOAP_FIELDS } from "../ui/clinical-catalog";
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

/**
 * What a write stores: the validated changes, with `fieldValues` already
 * merged into the whole stored object (null = none), see withFieldValues.
 */
type WriteChanges = Omit<ConsultationChanges, "fieldValues"> & { fieldValues?: Record<string, unknown> | null };

/** Validated changes as Prisma data: a cleared JSON section is SQL NULL (DbNull), never JSON null. */
function toWriteData(changes: WriteChanges) {
  const { physicalExam, extraData, fieldValues, ...rest } = changes;
  return {
    ...rest,
    ...(fieldValues !== undefined && {
      fieldValues: fieldValues === null ? Prisma.DbNull : (fieldValues as Prisma.InputJsonValue),
    }),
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
function effectiveChanges(stored: ConsultationEditableFields, changes: WriteChanges): WriteChanges {
  // fieldValues is compared as a whole here (not expanded): any changed key keeps it.
  const changed = new Set(Object.keys(diff(stored, { ...stored, ...changes })));
  return Object.fromEntries(Object.entries(changes).filter(([field]) => changed.has(field))) as WriteChanges;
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

// ---------------------------------------------------------------------------
// Configurable fields (dynamic expediente)
// ---------------------------------------------------------------------------

const INVALID_FORM_VERSION = { formVersionId: ["La versión del formulario no es válida. Recarga la página."] };

/** The published «Consulta» version to validate against: requested, else stored, else current. */
async function consultationForm(tx: AuditTx, requested: string | undefined, stored: string | null): Promise<FormVersionView> {
  const version = await resolvePublishedVersion(tx, FormScope.CONSULTATION, requested ?? stored);
  if (!version) throw new ConsultationValidationError(INVALID_FORM_VERSION);
  return version;
}

/** Stored values with a validated patch applied (retired keys are kept). */
function mergedFieldValues(version: FormVersionView, stored: unknown, patch: Record<string, unknown> | undefined): FieldValues {
  const current = asFieldValues(stored);
  if (!patch) return current;
  const result = validateFieldValuesPatch(version.definition, patch);
  if (!result.ok) throw new ConsultationValidationError(result.errors);
  return mergeFieldValues(current, result.patch);
}

function storedJson(values: FieldValues): FieldValues | null {
  return Object.keys(values).length > 0 ? values : null;
}

/**
 * Replaces the client's `fieldValues` patch and `formVersionId` with what is
 * written: the merged values and the version they were validated with. Only
 * when the request touched the configurable fields, so a save of other fields
 * doesn't move the record to another form version.
 */
function withFieldValues(
  changes: ConsultationChanges,
  version: FormVersionView,
  stored: unknown,
): WriteChanges {
  if (changes.fieldValues === undefined && changes.formVersionId === undefined) return changes;
  const merged = mergedFieldValues(version, stored, changes.fieldValues);
  return { ...changes, fieldValues: storedJson(merged), formVersionId: version.id };
}

async function assertVisitAvailable(tx: AuditTx, visitId: string, patientId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ patientId: string; status: VisitStatus }[]>`
    SELECT "patientId", "status" FROM "visits" WHERE "id" = ${visitId} FOR SHARE`;
  const visit = rows[0];
  if (!visit || visit.patientId !== patientId || visit.status === VisitStatus.CANCELLED) {
    throw new ConsultationVisitNotFoundError(visitId);
  }
  const existing = await tx.consultation.findFirst({ where: { visitId }, select: { id: true } });
  if (existing) throw new ConsultationVisitTakenError(visitId);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * New DRAFT for an active patient. SOAP, vitals and exam may be partial or
 * absent. The responsible veterinarian is the actor; status, version and
 * clinicalDataVersion are set here, never from input.
 * Permission: CONSULTATION_PERMISSIONS.write and .read.
 */
export async function createConsultationDraft(actor: SessionUser, input: unknown): Promise<ConsultationDetail> {
  authorizeWrite(actor);
  const { patientId, visitId, ...fields } = parseConsultationInput(createConsultationDraftSchema, input);

  try {
    return await runConsultationWrite(async (tx) => {
      const patient = await consultationRepository.lockPatientForShare(tx, patientId);
      if (!patient) throw new ConsultationPatientNotFoundError(patientId);
      if (patient.deletedAt) throw new ConsultationPatientInactiveError(patientId);
      if (visitId) await assertVisitAvailable(tx, visitId, patientId);

      // Every consultation records the form version it is captured with.
      const version = await consultationForm(tx, fields.formVersionId, null);
      const picked = { ...pickConsultationChanges(fields), formVersionId: version.id };
      const changes = picked.fieldValues === undefined ? picked : withFieldValues(picked, version, null);

      const created = await auditedCreate(tx, { actor }, "Consultation", {
        ...toWriteData(changes),
        patientId,
        visitId: visitId ?? null,
        veterinarianId: actor.id,
        status: ConsultationStatus.DRAFT,
        clinicalDataVersion: CLINICAL_DATA_VERSION,
      });
      return consultationRepository.findDetailInTx(tx, created.id);
    });
  } catch (error) {
    // Two «Guardar» on the same visit at once: the unique index on visitId lets one through.
    if (visitId && isUniqueViolation(error)) throw new ConsultationVisitTakenError(visitId);
    throw error;
  }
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
    const stored = await consultationRepository.findEditableFields(tx, id);
    const resolved: WriteChanges =
      changes.fieldValues !== undefined || changes.formVersionId !== undefined
        ? withFieldValues(changes, await consultationForm(tx, changes.formVersionId, stored.formVersionId), stored.fieldValues)
        : changes;
    const effective = effectiveChanges(stored, resolved);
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
    // Required configurable fields are checked on what gets written, with the form it is closed with.
    const version = await consultationForm(tx, changes.formVersionId, stored.formVersionId);
    const resolved = withFieldValues(changes, version, stored.fieldValues);
    const finalValues = resolved.fieldValues === undefined ? asFieldValues(stored.fieldValues) : asFieldValues(resolved.fieldValues);
    const missing = missingRequired(version.definition, finalValues);
    if (missing.length > 0) throw new ConsultationValidationError(missingRequiredErrors(missing, "para cerrar la consulta"));
    const effective = effectiveChanges(stored, resolved);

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

// ---------------------------------------------------------------------------
// The queue visit's consultation («Iniciar atención» / «Marcar como atendido»)
// ---------------------------------------------------------------------------
//
// Both run inside the queue's own runAudited transaction (queue.service), so the
// visit's status change and the consultation write commit together or not at all.

/** A field still blank that closing the visit's consultation requires. */
export type MissingClosingField = {
  /** Core text field (chiefComplaint, diagnosis, plan) or a configurable field's key. */
  key: string;
  label: string;
  /** true for a configurable field of the «Consulta» form («Obligatorio para cerrar»). */
  configurable: boolean;
};

export type VisitDraftCloseResult =
  /** No open draft on the visit (none, already closed or deactivated): nothing to close. */
  | { kind: "none" }
  | { kind: "closed"; consultationId: string }
  /** Required fields are blank: nothing was written. */
  | { kind: "incomplete"; consultationId: string; missing: MissingClosingField[] };

const CORE_FIELD_LABELS: ReadonlyMap<string, string> = new Map(SOAP_FIELDS.map((field) => [field.key, field.label]));

/**
 * «Iniciar atención»: the visit's DRAFT, created at once (empty) so the
 * consultation exists before anything is typed, and every later save is an
 * update. Idempotent: the visit's existing consultation is returned as is
 * (unique visitId: one per visit; restarting after «Devolver a la cola» reuses
 * it). The responsible veterinarian is the actor. Audited as a CREATE.
 * Returns null, writing nothing, when the actor can't write consultations: the
 * visit still starts, and the consultation screen creates the draft for whoever
 * opens it.
 */
export async function ensureVisitDraftInTx(
  tx: AuditTx,
  actor: SessionUser,
  visit: { id: string; patientId: string },
): Promise<{ id: string } | null> {
  if (!can(actor, CONSULTATION_PERMISSIONS.write) || !can(actor, CONSULTATION_PERMISSIONS.read)) return null;
  const existing = await tx.consultation.findUnique({ where: { visitId: visit.id }, select: { id: true } });
  if (existing) return existing;
  const version = await resolvePublishedVersion(tx, FormScope.CONSULTATION, null);
  const created = await auditedCreate(tx, { actor }, "Consultation", {
    patientId: visit.patientId,
    visitId: visit.id,
    veterinarianId: actor.id,
    status: ConsultationStatus.DRAFT,
    clinicalDataVersion: CLINICAL_DATA_VERSION,
    formVersionId: version?.id ?? null,
  });
  return { id: created.id };
}

/**
 * «Marcar como atendido»: closes the visit's open DRAFT with what is stored
 * (the screen autosaves first). Same closing rule as closeConsultation: the
 * core fields and the form's «Obligatorio para cerrar» fields must be filled;
 * otherwise nothing is written and the blank fields are returned, so the
 * queue refuses to finish the visit. Requires consultations:write and :read
 * (ForbiddenError) when there is a draft to close.
 */
export async function closeVisitDraftInTx(tx: AuditTx, actor: SessionUser, visitId: string): Promise<VisitDraftCloseResult> {
  const found = await tx.consultation.findUnique({ where: { visitId }, select: { id: true } });
  if (!found) return { kind: "none" };
  const row = await consultationRepository.lockForWrite(tx, found.id);
  if (!row || row.deletedAt || row.status === ConsultationStatus.CLOSED) return { kind: "none" };
  authorizeWrite(actor);

  const stored = await consultationRepository.findEditableFields(tx, found.id);
  const missing: MissingClosingField[] = Object.keys(closingFieldErrors(stored, {}) ?? {}).map((key) => ({
    key,
    label: CORE_FIELD_LABELS.get(key) ?? key,
    configurable: false,
  }));
  const version = await resolvePublishedVersion(tx, FormScope.CONSULTATION, stored.formVersionId);
  if (version) {
    for (const field of missingRequired(version.definition, asFieldValues(stored.fieldValues))) {
      missing.push({ key: field.key, label: field.label, configurable: true });
    }
  }
  if (missing.length > 0) return { kind: "incomplete", consultationId: found.id, missing };

  await updateConsultationRow(tx, actor, found.id, { status: ConsultationStatus.CLOSED, closedAt: new Date() }, row.version);
  return { kind: "closed", consultationId: found.id };
}

// ---------------------------------------------------------------------------
// Visit reason (motivo de la visita), edited from the consultation
// ---------------------------------------------------------------------------

const visitReasonsSchema = z.strictObject({
  visitId: z.uuid({ error: "La visita no es un identificador válido." }),
  reasons: z.array(z.enum(VisitReason, { error: "Motivo desconocido." })).max(7, "Demasiados motivos."),
});

/**
 * Changes the motivos of the visit's queue entry (Gustavo, round 3: staff
 * edit them from the consultation). Logged on the queue entry with before ->
 * after. Refused once the visit's consultation is closed, or when the visit
 * was cancelled. Permission: CONSULTATION_PERMISSIONS.write.
 */
export async function updateVisitReasons(actor: SessionUser, input: unknown): Promise<VisitReason[]> {
  authorize(actor, CONSULTATION_PERMISSIONS.write);
  const { visitId, reasons } = parseConsultationInput(visitReasonsSchema, input);

  return runConsultationWrite(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
      select: { status: true, queueEntryId: true, consultation: { select: { id: true, status: true, deletedAt: true } } },
    });
    if (!visit || visit.status === VisitStatus.CANCELLED) throw new ConsultationVisitNotFoundError(visitId);
    if (visit.consultation && !visit.consultation.deletedAt && visit.consultation.status === ConsultationStatus.CLOSED) {
      throw new ConsultationClosedError(visit.consultation.id);
    }
    const entry = await setEntryReasons(tx, { actor }, visit.queueEntryId, reasons);
    return entry.reasons;
  });
}
