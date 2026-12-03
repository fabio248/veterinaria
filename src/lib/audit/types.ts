import type { AuditAction, Consultation, FormDefinition, FormVersion, Patient, Person, Prisma, User, Visit } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth/types";

export type { AuditAction };

export type FieldChange = { from: unknown; to: unknown };
export type AuditChanges = Record<string, FieldChange>;

/** Who is making the change. ip / userAgent default to the current request's. */
export type AuditContext = { actor: SessionUser; ip?: string | null; userAgent?: string | null };

export type DiffOptions = {
  /** Extra fields to leave out, on top of secrets and bookkeeping fields. */
  omit?: readonly string[];
  /**
   * Allow-list for sensitive models. When set, only these fields keep their
   * values in `changes`; every other changed field is still listed, but its
   * values are replaced by REDACTED (null stays null, so "filled in" vs
   * "cleared" remains visible). Unset = all values are kept.
   */
  keepValues?: readonly string[];
  /** JSON object fields logged one key deeper, as `field.key` (see diff()). "field.*" in keepValues keeps their values. */
  expand?: readonly string[];
};

declare const auditTxBrand: unique symbol;

/**
 * A transaction client opened by runAudited(). The brand makes it impossible
 * to pass the plain `prisma` client to the audited helpers.
 */
export type AuditTx = Prisma.TransactionClient & { readonly [auditTxBrand]: true };

/** Set by the audited helpers; callers never pass them. */
type AuditManagedField = "id" | "createdById" | "updatedById" | "createdAt" | "updatedAt";

/**
 * Models that can be written through the audited helpers. To add one, give
 * it createdById / updatedById columns, add it here and to MODEL_CONFIG in
 * audited.ts. Inputs use scalar foreign keys (e.g. roleId), not `connect`.
 */
export type AuditedModels = {
  User: {
    record: User;
    create: Omit<Prisma.UserUncheckedCreateInput, AuditManagedField>;
    update: Omit<Prisma.UserUncheckedUpdateInput, AuditManagedField>;
  };
  Person: {
    record: Person;
    create: Omit<Prisma.PersonUncheckedCreateInput, AuditManagedField>;
    update: Omit<Prisma.PersonUncheckedUpdateInput, AuditManagedField>;
  };
  Patient: {
    record: Patient;
    create: Omit<Prisma.PatientUncheckedCreateInput, AuditManagedField>;
    update: Omit<Prisma.PatientUncheckedUpdateInput, AuditManagedField>;
  };
  Visit: {
    record: Visit;
    create: Omit<Prisma.VisitUncheckedCreateInput, AuditManagedField>;
    update: Omit<Prisma.VisitUncheckedUpdateInput, AuditManagedField>;
  };
  Consultation: {
    record: Consultation;
    create: Omit<Prisma.ConsultationUncheckedCreateInput, AuditManagedField | VersionField>;
    update: Omit<Prisma.ConsultationUncheckedUpdateInput, AuditManagedField | VersionField>;
  };
  FormDefinition: {
    record: FormDefinition;
    create: Omit<Prisma.FormDefinitionUncheckedCreateInput, AuditManagedField>;
    update: Omit<Prisma.FormDefinitionUncheckedUpdateInput, AuditManagedField>;
  };
  FormVersion: {
    record: FormVersion;
    create: Omit<Prisma.FormVersionUncheckedCreateInput, AuditManagedField | VersionField>;
    update: Omit<Prisma.FormVersionUncheckedUpdateInput, AuditManagedField | VersionField>;
  };
};

/** Optimistic-lock column; only the helpers write it (see expectedVersion). */
type VersionField = "version";

export type AuditedModel = keyof AuditedModels;
export type AuditedRecord<M extends AuditedModel> = AuditedModels[M]["record"];
export type AuditedCreateData<M extends AuditedModel> = AuditedModels[M]["create"];
export type AuditedUpdateData<M extends AuditedModel> = AuditedModels[M]["update"];

export type AuditedUpdateOptions = {
  /** Defaults to UPDATE. Use ROLE_CHANGE etc. when it describes the change better. */
  action?: Extract<AuditAction, "UPDATE" | "ROLE_CHANGE" | "PUBLISH">;
  diff?: DiffOptions;
  /**
   * Replaces the computed `changes` in the audit row (e.g. PUBLISH logs a
   * readable list of changed questions instead of the definition JSON). The
   * row is still written only when the computed diff isn't empty.
   */
  changes?: AuditChanges;
  /**
   * Optimistic concurrency. Required for versioned models (Consultation),
   * rejected for the rest. The row is locked, checked and its version
   * incremented in the same transaction. Throws AuditedRecordNotFoundError,
   * AuditedRecordDeactivatedError or StaleVersionError (see errors.ts).
   */
  expectedVersion?: number;
};

/** An audit row for an event that isn't a model write (e.g. password reset). */
export type AuditEvent = {
  action: AuditAction;
  entityType: string;
  entityId: string;
  changes?: AuditChanges;
};

/** Login and own-password events, written without an audited transaction (the auth library does the write). */
export type SecurityEvent = {
  action: Extract<AuditAction, "LOGIN" | "LOGIN_FAILED" | "PASSWORD_CHANGE">;
  /** The user's id, or the attempted email when no user matched. */
  entityId: string;
  actorId: string | null;
  ip: string | null;
  userAgent: string | null;
};

export const auditLogSelect = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  changes: true,
  ip: true,
  createdAt: true,
  actor: { select: { id: true, name: true } },
} satisfies Prisma.AuditLogSelect;

/** One row of the bitácora viewer. */
export type AuditLogEntry = Prisma.AuditLogGetPayload<{ select: typeof auditLogSelect }>;

/** Viewer filters, parsed from the URL. Dates are YYYY-MM-DD in clinic local time. */
export type AuditLogFilters = {
  actorId?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
  cursor?: string;
};

export type AuditLogPage = { entries: AuditLogEntry[]; nextCursor: string | null };

export type AuditActorOption = { id: string; name: string };
