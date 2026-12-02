/**
 * Input contracts of the consultation services (Zod 4).
 *
 * - Every object is strict: unknown keys are rejected, so status, closedAt,
 *   deletedAt, veterinarianId, createdById, updatedById and version can never
 *   be set from input. The services set them.
 * - Clinical fields: `undefined` (absent) keeps the stored value, `null`
 *   clears it. Blank text is stored as null.
 * - Messages are Spanish and never echo submitted values (Zod 4 issues carry
 *   no input), so validation errors are safe to log or return.
 * - Limits are technical size caps (see CONSULTATION_LIMITS), not clinical
 *   ranges. Vital signs are only checked for type and sign.
 * - Shared with the browser if forms reuse it: no Node-only APIs.
 */
import { z } from "zod";
import { ConsultationStatus, DehydrationLevel, MucousMembraneColor, VisitReason } from "@/generated/prisma/enums";
import { closingFieldErrors, type ClosingSnapshot } from "../closing";
import {
  CONSULTATION_LIMITS,
  CONSULTATION_PAGE_SIZE,
  PHYSICAL_EXAM_STATUS,
} from "../constants";
import { ConsultationValidationError } from "../errors";

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

/**
 * Fields the services own, named in "not allowed" messages so callers see why
 * the input was rejected. Any other unknown key is only counted: key names
 * come from the client and could carry free text.
 */
const NAMED_FORBIDDEN_KEYS = new Set([
  "id",
  "patientId",
  "status",
  "closedAt",
  "deletedAt",
  "veterinarianId",
  "createdById",
  "updatedById",
  "version",
  "createdAt",
  "updatedAt",
  "clinicalDataVersion",
]);

function unknownKeysMessage(keys: string[]) {
  const named = keys.filter((key) => NAMED_FORBIDDEN_KEYS.has(key));
  const others = keys.length - named.length;
  const parts = [...named];
  if (others > 0) parts.push(others === 1 ? "1 campo desconocido" : `${others} campos desconocidos`);
  return `Campos no permitidos: ${parts.join("; ")}.`;
}

/** Error map for strict objects: Spanish messages, never client-supplied text. */
function objectErrors(subject: string) {
  return (issue: { code?: string; keys?: string[] }) => {
    if (issue.code === "unrecognized_keys" && issue.keys) return unknownKeysMessage(issue.keys);
    if (issue.code === "invalid_type") return `${subject} no tienen el formato esperado.`;
    return undefined;
  };
}

function formatNumber(value: number) {
  return value.toLocaleString("es-SV");
}

function uuid(label: string) {
  return z.uuid({ error: `${label} no es un identificador válido.` });
}

/** Optional-by-caller text that can be cleared with null; blank becomes null. */
function nullableText(label: string, max: number) {
  return z
    .string({ error: `${label} debe ser texto.` })
    .trim()
    .max(max, `${label} admite como máximo ${formatNumber(max)} caracteres.`)
    .nullable()
    .transform((value) => (value === null || value === "" ? null : value));
}

/** A measurement: finite number, not negative. No clinical range. */
/** "El peso no puede ser negativo." / "La temperatura no puede ser negativa." */
function notNegative(label: string) {
  return `${label} no puede ser ${label.startsWith("La ") ? "negativa" : "negativo"}.`;
}

function nullableMeasurement(label: string) {
  return z
    .number({ error: `${label} debe ser un número.` })
    .nonnegative(notNegative(label))
    .nullable();
}

/** A count per minute: whole number, not negative, fits the INTEGER column. */
function nullableCount(label: string) {
  return z
    .number({ error: `${label} debe ser un número.` })
    .int(`${label} debe ser un número entero.`)
    .nonnegative(notNegative(label))
    .max(CONSULTATION_LIMITS.int4Max, `${label} es demasiado grande.`)
    .nullable();
}

const INVALID_ATTENDED_AT = "La fecha de atención debe ser una fecha y hora válida con zona horaria (ISO 8601).";

/** ISO 8601 with time zone (or a Date); local times without offset are ambiguous. */
const attendedAtSchema = z
  .union([z.date({ error: INVALID_ATTENDED_AT }), z.iso.datetime({ offset: true, error: INVALID_ATTENDED_AT })], {
    error: INVALID_ATTENDED_AT,
  })
  .transform((value) => (value instanceof Date ? value : new Date(value)));

const INVALID_FOLLOW_UP = "La fecha de seguimiento debe ser una fecha válida (AAAA-MM-DD).";

/** A calendar date (clinic-local), stored as DATE: "2027-01-15" or a Date. */
const nullableDateSchema = z
  .union([z.date({ error: INVALID_FOLLOW_UP }), z.iso.date({ error: INVALID_FOLLOW_UP })], { error: INVALID_FOLLOW_UP })
  .transform((value) => (value instanceof Date ? value : new Date(`${value}T00:00:00.000Z`)))
  .nullable();

/** Motivos: known values only, each at most once (stored in the given order). */
const reasonsSchema = z
  .array(z.enum(VisitReason, { error: "Un motivo de la consulta no es válido." }), { error: "Los motivos deben ser una lista." })
  .max(Object.keys(VisitReason).length, "Hay demasiados motivos.")
  .transform((reasons) => [...new Set(reasons)]);

const expectedVersionSchema = z
  .number({ error: "Indica la versión de la consulta que estás editando." })
  .int("La versión de la consulta debe ser un número entero.")
  .min(1, "La versión de la consulta debe ser 1 o mayor.");

// ---------------------------------------------------------------------------
// Physical exam (versioned JSON, v1) and extra data
// ---------------------------------------------------------------------------

const INVALID_SYSTEM_KEY = `Cada sistema del examen físico se identifica con minúsculas, números y guion bajo (máximo ${CONSULTATION_LIMITS.physicalExamKey} caracteres).`;

/** Stable identifier chosen by the UI, e.g. "cardiovascular", "piel_y_anexos". */
const physicalExamSystemKey = z
  .string()
  .max(CONSULTATION_LIMITS.physicalExamKey, INVALID_SYSTEM_KEY)
  .regex(/^[a-z][a-z0-9_]*$/, INVALID_SYSTEM_KEY);

const physicalExamEntrySchema = z.strictObject(
  {
    status: z.enum(PHYSICAL_EXAM_STATUS, {
      error: "El estado de cada sistema debe ser normal, abnormal o not_evaluated.",
    }),
    notes: nullableText("Las notas del sistema", CONSULTATION_LIMITS.longText).optional(),
  },
  { error: objectErrors("Los datos del sistema") },
);

/** v1: { [system]: { status, notes? } }. The set of systems is open. */
export const physicalExamSchema = z
  .record(physicalExamSystemKey, physicalExamEntrySchema, {
    error: (issue) => {
      if (issue.code === "invalid_key") return INVALID_SYSTEM_KEY;
      if (issue.code === "invalid_type") return "El examen físico debe ser un objeto con un estado por sistema.";
      return undefined;
    },
  })
  .refine((exam) => Object.keys(exam).length <= CONSULTATION_LIMITS.physicalExamSystems, {
    error: `El examen físico admite como máximo ${CONSULTATION_LIMITS.physicalExamSystems} sistemas.`,
  });
export type PhysicalExam = z.infer<typeof physicalExamSchema>;

type JsonCheck = "ok" | "invalid" | "too_deep" | "too_large";

/**
 * Checks that `root` is plain JSON (null, string, finite number, boolean,
 * arrays and plain objects) within the depth and node limits. Iterative, so
 * deeply nested input can't overflow the stack. Cycles exceed the depth limit;
 * shared references and huge arrays exhaust the node budget before they can
 * blow up serialization.
 */
function checkJson(root: unknown): JsonCheck {
  const { extraDataDepth: maxDepth, extraDataNodes: maxNodes } = CONSULTATION_LIMITS;
  const pending: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  let visited = 0;

  while (pending.length > 0) {
    const { value, depth } = pending.pop()!;
    visited += 1;
    if (value === null || typeof value === "string" || typeof value === "boolean") continue;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return "invalid";
      continue;
    }
    if (typeof value !== "object") return "invalid";

    const isArray = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (!isArray && prototype !== Object.prototype && prototype !== null) return "invalid";

    const children: unknown[] = isArray ? value : Object.values(value);
    if (children.length === 0) continue;
    if (depth >= maxDepth) return "too_deep";
    if (visited + pending.length + children.length > maxNodes) return "too_large";
    for (const child of children) pending.push({ value: child, depth: depth + 1 });
  }
  return "ok";
}

const EXTRA_DATA_MESSAGES: Record<Exclude<JsonCheck, "ok">, string> = {
  invalid: "Los datos clínicos adicionales solo admiten texto, números, verdadero/falso, null, listas y objetos.",
  too_deep: `Los datos clínicos adicionales tienen demasiados niveles de anidación (máximo ${CONSULTATION_LIMITS.extraDataDepth}).`,
  too_large: "Los datos clínicos adicionales son demasiado grandes.",
};

/** Sections not yet confirmed with the clinic: any JSON object, size-capped. */
export const extraDataSchema = z
  .record(z.string(), z.unknown(), { error: "Los datos clínicos adicionales deben ser un objeto JSON." })
  .superRefine((data, ctx) => {
    const result = checkJson(data);
    if (result !== "ok") {
      ctx.addIssue({ code: "custom", message: EXTRA_DATA_MESSAGES[result] });
      return;
    }
    // Safe to serialize now: bounded depth and node count, no cycles.
    if (JSON.stringify(data).length > CONSULTATION_LIMITS.extraDataChars) {
      ctx.addIssue({ code: "custom", message: EXTRA_DATA_MESSAGES.too_large });
    }
  })
  .transform((data) => data as Record<string, JsonValue>);

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

// ---------------------------------------------------------------------------
// Clinical fields shared by create / update / close
// ---------------------------------------------------------------------------

const clinicalFieldsShape = {
  chiefComplaint: nullableText("El motivo de consulta", CONSULTATION_LIMITS.shortText).optional(),
  subjective: nullableText("La sección subjetiva", CONSULTATION_LIMITS.longText).optional(),
  objective: nullableText("La sección objetiva", CONSULTATION_LIMITS.longText).optional(),
  diagnosis: nullableText("El diagnóstico", CONSULTATION_LIMITS.longText).optional(),
  plan: nullableText("El plan", CONSULTATION_LIMITS.longText).optional(),
  reasons: reasonsSchema.optional(),
  vaccines: nullableText("Las vacunas aplicadas", CONSULTATION_LIMITS.shortText).optional(),
  antiparasitic: nullableText("El antiparasitario aplicado", CONSULTATION_LIMITS.shortText).optional(),
  followUpDate: nullableDateSchema.optional(),
  weightKg: nullableMeasurement("El peso").optional(),
  temperatureC: nullableMeasurement("La temperatura").optional(),
  heartRateBpm: nullableCount("La frecuencia cardiaca").optional(),
  respiratoryRateRpm: nullableCount("La frecuencia respiratoria").optional(),
  capillaryRefillSec: nullableMeasurement("El tiempo de llenado capilar").optional(),
  mucousMembranes: z.enum(MucousMembraneColor, { error: "La coloración de mucosas no es válida." }).nullable().optional(),
  dehydration: z.enum(DehydrationLevel, { error: "El porcentaje de deshidratación no es válido." }).nullable().optional(),
  physicalExam: physicalExamSchema.nullable().optional(),
  extraData: extraDataSchema.nullable().optional(),
  /** Required column: can be changed, never cleared. */
  attendedAt: attendedAtSchema.optional(),
  /**
   * Configurable fields (dynamic expediente): a patch keyed by field key,
   * null clears a field. Validated by the service against `formVersionId`
   * (src/modules/forms/definition/values.ts).
   */
  fieldValues: z.record(z.string(), z.unknown(), { error: "Los campos del formulario deben ser un objeto." }).optional(),
  /** The published «Consulta» form version the screen rendered (drafts move to it on save). */
  formVersionId: uuid("La versión del formulario").optional(),
};

const CHANGE_KEYS = Object.keys(clinicalFieldsShape) as (keyof typeof clinicalFieldsShape)[];

// ---------------------------------------------------------------------------
// Operation contracts
// ---------------------------------------------------------------------------

/** New DRAFT. veterinarianId, status, version… are set by the service. */
export const createConsultationDraftSchema = z.strictObject(
  {
    patientId: uuid("El paciente"),
    /** The queue visit («Iniciar atención») this consultation belongs to; set once. */
    visitId: uuid("La visita").optional(),
    ...clinicalFieldsShape,
  },
  { error: objectErrors("Los datos de la consulta") },
);

const draftChangesShape = {
  id: uuid("La consulta"),
  expectedVersion: expectedVersionSchema,
  ...clinicalFieldsShape,
};

/** Partial save of an active DRAFT. At least one field must be sent. */
export const updateConsultationDraftSchema = z
  .strictObject(draftChangesShape, { error: objectErrors("Los datos de la consulta") })
  .refine((input) => CHANGE_KEYS.some((key) => input[key] !== undefined), {
    error: "No hay cambios para guardar.",
  });

/**
 * Close an active DRAFT, optionally saving last changes in the same step.
 * The closing rule is checked on the merged result (see assertClosable).
 */
export const closeConsultationSchema = z.strictObject(draftChangesShape, {
  error: objectErrors("Los datos de la consulta"),
});

export const consultationIdSchema = uuid("La consulta");
export const patientIdSchema = uuid("El paciente");

export type CreateConsultationDraftInput = z.infer<typeof createConsultationDraftSchema>;
export type UpdateConsultationDraftInput = z.infer<typeof updateConsultationDraftSchema>;
export type CloseConsultationInput = z.infer<typeof closeConsultationSchema>;
/** The clinical changes of an update / close, without id and expectedVersion. */
export type ConsultationChanges = Omit<UpdateConsultationDraftInput, "id" | "expectedVersion">;

/** Only the fields that were sent (undefined = keep). */
export function pickConsultationChanges(input: ConsultationChanges): ConsultationChanges {
  return Object.fromEntries(
    Object.entries(input).filter(([key, value]) => CHANGE_KEYS.includes(key as never) && value !== undefined),
  ) as ConsultationChanges;
}

// ---------------------------------------------------------------------------
// Closing rule
// ---------------------------------------------------------------------------

export { closingFieldErrors, type ClosingSnapshot } from "../closing";

/** Throws ConsultationValidationError unless the merged state can close. */
export function assertClosable(stored: ClosingSnapshot, changes: ConsultationChanges): void {
  const errors = closingFieldErrors(stored, changes);
  if (errors) throw new ConsultationValidationError(errors);
}

// ---------------------------------------------------------------------------
// History: keyset pagination by attendedAt DESC, id DESC
// ---------------------------------------------------------------------------

/*
 * The cursor is OPAQUE, NOT SECRET OR AUTHENTICATED: base64url is an encoding,
 * so a client can read or forge one. It only says where the next page starts.
 * It records the query it belongs to (patient + status filter) so that reusing
 * it for another history fails loudly instead of returning a wrong page, but
 * the service always applies the permission check and the patientId /
 * deletedAt / status filters from the validated input, never from the cursor.
 * It contains no clinical data.
 */

/** Position after the last row of a page. */
export type ConsultationCursor = { attendedAt: Date; id: string };

/** The history query a cursor belongs to. */
export type ConsultationCursorScope = { patientId: string; status: ConsultationStatus | null };

type DecodedConsultationCursor = ConsultationCursor & ConsultationCursorScope;

const CURSOR_FORMAT_VERSION = 1;

const cursorPayloadSchema = z.strictObject({
  v: z.literal(CURSOR_FORMAT_VERSION),
  attendedAt: z.iso.datetime(),
  id: z.uuid(),
  patientId: z.uuid(),
  status: z.enum(ConsultationStatus).nullable(),
});

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const MAX_CURSOR_LENGTH = 512;
const INVALID_CURSOR = "El cursor de paginación no es válido.";
const FOREIGN_CURSOR = "El cursor de paginación corresponde a otro historial o filtro. Vuelve a la primera página.";

/** Opaque base64url token for the page after `position`, within `scope`. */
export function encodeConsultationCursor(position: ConsultationCursor, scope: ConsultationCursorScope): string {
  const json = JSON.stringify({
    v: CURSOR_FORMAT_VERSION,
    attendedAt: position.attendedAt.toISOString(),
    id: position.id,
    patientId: scope.patientId,
    status: scope.status,
  });
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The cursor with its scope, or null if the token is malformed. */
export function decodeConsultationCursor(token: string): DecodedConsultationCursor | null {
  if (token.length > MAX_CURSOR_LENGTH || !BASE64URL.test(token)) return null;
  try {
    const base64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const parsed = cursorPayloadSchema.safeParse(JSON.parse(atob(base64)));
    if (!parsed.success) return null;
    const { attendedAt, id, patientId, status } = parsed.data;
    return { attendedAt: new Date(attendedAt), id, patientId, status };
  } catch {
    return null;
  }
}

const cursorSchema = z.string({ error: INVALID_CURSOR }).transform((token, ctx) => {
  const cursor = decodeConsultationCursor(token);
  if (!cursor) {
    ctx.addIssue({ code: "custom", message: INVALID_CURSOR });
    return z.NEVER;
  }
  return cursor;
});

/**
 * A patient's history, newest first (attendedAt DESC, id DESC). Includes
 * DRAFT and CLOSED unless `status` filters; deactivated rows are excluded by
 * the service. A cursor must come from the same patient and status filter;
 * the output cursor is the bare position.
 */
export const listPatientConsultationsSchema = z
  .strictObject(
    {
      patientId: uuid("El paciente"),
      cursor: cursorSchema.optional(),
      limit: z
        .number({ error: "El tamaño de página debe ser un número." })
        .int("El tamaño de página debe ser un número entero.")
        .min(1, "El tamaño de página debe ser al menos 1.")
        .max(CONSULTATION_PAGE_SIZE.max, `El tamaño de página admite como máximo ${CONSULTATION_PAGE_SIZE.max}.`)
        .default(CONSULTATION_PAGE_SIZE.default),
      status: z.enum(ConsultationStatus, { error: "El estado debe ser DRAFT o CLOSED." }).optional(),
    },
    { error: objectErrors("Los filtros del historial") },
  )
  .superRefine((input, ctx) => {
    if (!input.cursor) return;
    if (input.cursor.patientId !== input.patientId || input.cursor.status !== (input.status ?? null)) {
      ctx.addIssue({ code: "custom", path: ["cursor"], message: FOREIGN_CURSOR });
    }
  })
  .transform(({ cursor, ...rest }) => ({
    ...rest,
    ...(cursor && { cursor: { attendedAt: cursor.attendedAt, id: cursor.id } satisfies ConsultationCursor }),
  }));
export type ListPatientConsultationsInput = z.infer<typeof listPatientConsultationsSchema>;

// ---------------------------------------------------------------------------
// Parsing at the service boundary
// ---------------------------------------------------------------------------

/** Parses `input` or throws ConsultationValidationError (messages only, no values). */
export function parseConsultationInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) throw ConsultationValidationError.fromZod(result.error);
  return result.data;
}
