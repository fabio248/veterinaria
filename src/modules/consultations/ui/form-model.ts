/**
 * State model of the consultation form and its translation into action
 * inputs. Pure (no React, no server code): unit-testable and shared by the
 * new-draft and edit screens.
 *
 * Principles:
 * - Everything the user types is kept as text (vital signs included: "38,"
 *   stays "38," while typing). The server normalizes and validates; nothing
 *   here re-implements the schema's rules.
 * - Absent vs null: an update sends only the fields that differ from the
 *   baseline (what was loaded or last saved). Unchanged = absent (keep);
 *   emptied = null (clear).
 * - The physical exam is sent as a whole object (the schema's shape) and only
 *   when it changed. Entries the user didn't touch, and systems stored under
 *   keys outside the catalog, are sent back exactly as stored, so saving never
 *   silently drops saved clinical information.
 */
import {
  CONSULTATION_TEXT_FIELDS,
  CONSULTATION_VITAL_FIELDS,
  PHYSICAL_EXAM_STATUS,
  type ConsultationTextField,
  type ConsultationVitalField,
  type PhysicalExamStatus,
} from "../constants";
import type { ConsultationDetail } from "../types";
import type { FormDefinitionV1 } from "@/modules/forms/definition/schema";
import { toUiValues, uiPatch, type UiValues } from "@/modules/forms/definition/ui-values";
import { asFieldValues } from "@/modules/forms/definition/values";
import { PHYSICAL_EXAM_SYSTEMS, statusAdmitsNotes, type PhysicalExamSystemKey } from "./clinical-catalog";

export type ExamEntryValue = {
  /** null = sin registrar (the system isn't in the exam). */
  status: PhysicalExamStatus | null;
  /** Kept while the status changes; only sent when the status admits notes. */
  notes: string;
};

export type ConsultationFormValues = {
  text: Record<ConsultationTextField, string>;
  vitals: Record<ConsultationVitalField, string>;
  exam: Record<PhysicalExamSystemKey, ExamEntryValue>;
  /** Configurable fields of the dynamic expediente, as typed (absent = no form rendered). */
  custom?: UiValues;
};

/** The published «Consulta» form a screen renders (dynamic expediente). */
export type RenderedForm = { versionId: string; definition: FormDefinitionV1 };

/** What the form compares against: the loaded or last saved state. */
export type ConsultationFormBaseline = {
  values: ConsultationFormValues;
  /** The stored physicalExam object as loaded (null when none), kept to resend untouched entries verbatim. */
  storedExam: Record<string, unknown> | null;
  /** The form version the configurable fields are rendered with; sent with their changes. */
  formVersionId?: string | null;
};

/** The clinical changes of an update / close, in the schema's input shape. */
export type ConsultationFormChanges = Partial<Record<ConsultationTextField, string | null>> &
  Partial<Record<ConsultationVitalField, string | null>> & {
    physicalExam?: Record<string, unknown> | null;
    /** Patch of configurable fields (null clears one), with the version it was rendered with. */
    fieldValues?: Record<string, unknown>;
    formVersionId?: string;
  };

const CATALOG_KEYS: ReadonlySet<string> = new Set(PHYSICAL_EXAM_SYSTEMS.map((system) => system.key));
const STATUS_VALUES: ReadonlySet<string> = new Set(Object.values(PHYSICAL_EXAM_STATUS));

function mapKeys<K extends string, V>(keys: readonly K[], value: (key: K) => V): Record<K, V> {
  return Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, V>;
}

export function emptyFormValues(): ConsultationFormValues {
  return {
    text: mapKeys(CONSULTATION_TEXT_FIELDS, () => ""),
    vitals: mapKeys(CONSULTATION_VITAL_FIELDS, () => ""),
    exam: mapKeys(
      PHYSICAL_EXAM_SYSTEMS.map((system) => system.key),
      () => ({ status: null, notes: "" }),
    ),
  };
}

export function emptyBaseline(form?: RenderedForm | null): ConsultationFormBaseline {
  const values = emptyFormValues();
  return form ? { values: { ...values, custom: {} }, storedExam: null, formVersionId: form.versionId } : { values, storedExam: null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** A stored exam entry as form state; anything unrecognized reads as "sin registrar" (and is kept verbatim if untouched). */
function entryFromStored(stored: unknown): ExamEntryValue {
  if (!isRecord(stored) || typeof stored.status !== "string" || !STATUS_VALUES.has(stored.status)) {
    return { status: null, notes: "" };
  }
  return { status: stored.status as PhysicalExamStatus, notes: typeof stored.notes === "string" ? stored.notes : "" };
}

/** Stored number as editable text. No locale formatting: "38.5" is what the server returns and accepts. */
function numberToText(value: number | null): string {
  return value === null ? "" : String(value);
}

/** The baseline of an existing consultation (with the configurable fields of `form`, when rendered). */
export function baselineFromDetail(detail: ConsultationDetail, form?: RenderedForm | null): ConsultationFormBaseline {
  const storedExam = isRecord(detail.physicalExam) ? (detail.physicalExam as Record<string, unknown>) : null;
  const values: ConsultationFormValues = {
    text: mapKeys(CONSULTATION_TEXT_FIELDS, (field) => detail[field] ?? ""),
    vitals: mapKeys(CONSULTATION_VITAL_FIELDS, (field) => numberToText(detail[field])),
    exam: mapKeys(
      PHYSICAL_EXAM_SYSTEMS.map((system) => system.key),
      (key) => entryFromStored(storedExam?.[key]),
    ),
  };
  if (!form) return { values, storedExam };
  const custom = toUiValues(form.definition, asFieldValues(detail.fieldValues));
  return { values: { ...values, custom }, storedExam, formVersionId: form.versionId };
}

function sameEntry(a: ExamEntryValue, b: ExamEntryValue): boolean {
  return a.status === b.status && a.notes === b.notes;
}

/**
 * The physicalExam object the form would store, or null when empty:
 * - systems outside the catalog: as stored;
 * - catalog systems unchanged since the baseline: as stored (verbatim);
 * - changed systems: { status, notes? } with notes only when the status
 *   admits them and they aren't blank; "sin registrar" leaves the system out.
 */
export function buildPhysicalExam(values: ConsultationFormValues, baseline: ConsultationFormBaseline): Record<string, unknown> | null {
  const stored = baseline.storedExam ?? {};
  const exam: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(stored)) {
    if (!CATALOG_KEYS.has(key)) exam[key] = entry;
  }
  for (const { key } of PHYSICAL_EXAM_SYSTEMS) {
    const current = values.exam[key];
    if (sameEntry(current, baseline.values.exam[key]) && Object.hasOwn(stored, key)) {
      exam[key] = stored[key];
      continue;
    }
    if (current.status === null) continue;
    const notes = statusAdmitsNotes(current.status) ? current.notes.trim() : "";
    exam[key] = notes ? { status: current.status, notes } : { status: current.status };
  }
  return Object.keys(exam).length > 0 ? exam : null;
}

/** Key-order independent serialization, to compare JSON sections. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Fields that differ from the baseline, ready for the actions: text and
 * vital signs as typed (blank -> null), the exam as a whole object. Fields
 * not returned are absent, i.e. kept as stored.
 */
export function formChanges(values: ConsultationFormValues, baseline: ConsultationFormBaseline): ConsultationFormChanges {
  const changes: ConsultationFormChanges = {};
  for (const field of CONSULTATION_TEXT_FIELDS) {
    const value = values.text[field];
    if (value !== baseline.values.text[field]) changes[field] = value.trim() === "" ? null : value;
  }
  for (const field of CONSULTATION_VITAL_FIELDS) {
    const value = values.vitals[field];
    if (value !== baseline.values.vitals[field]) changes[field] = value.trim() === "" ? null : value;
  }
  const exam = buildPhysicalExam(values, baseline);
  if (stableStringify(exam) !== stableStringify(baseline.storedExam)) changes.physicalExam = exam;
  if (values.custom) {
    const patch = uiPatch(baseline.values.custom ?? {}, values.custom);
    if (Object.keys(patch).length > 0) {
      changes.fieldValues = patch;
      if (baseline.formVersionId) changes.formVersionId = baseline.formVersionId;
    }
  }
  return changes;
}

export function hasPendingChanges(values: ConsultationFormValues, baseline: ConsultationFormBaseline): boolean {
  return Object.keys(formChanges(values, baseline)).length > 0;
}

/**
 * Input of createConsultationDraftAction: the patient plus whatever was filled
 * in, the queue visit it belongs to and the form version it was rendered with.
 */
export function buildCreateInput(patientId: string, values: ConsultationFormValues, context: { visitId?: string; form?: RenderedForm | null } = {}) {
  return {
    patientId,
    ...(context.visitId && { visitId: context.visitId }),
    ...(context.form && { formVersionId: context.form.versionId }),
    ...formChanges(values, emptyBaseline(context.form)),
  };
}

/** Input of updateConsultationDraftAction: only the changed fields, at the version being edited. */
export function buildUpdateInput(id: string, expectedVersion: number, values: ConsultationFormValues, baseline: ConsultationFormBaseline) {
  return { id, expectedVersion, ...formChanges(values, baseline) };
}

/** Input of closeConsultationAction: same as update; may carry no changes (close as is). */
export function buildCloseInput(id: string, expectedVersion: number, values: ConsultationFormValues, baseline: ConsultationFormBaseline) {
  return buildUpdateInput(id, expectedVersion, values, baseline);
}

/** The baseline after a successful save of `values` (what the server now holds, as the user typed it). */
export function baselineAfterSave(values: ConsultationFormValues, previous: ConsultationFormBaseline): ConsultationFormBaseline {
  return { values, storedExam: buildPhysicalExam(values, previous), formVersionId: previous.formVersionId };
}
