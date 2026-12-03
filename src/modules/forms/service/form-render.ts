import "server-only";
import type { FormScope } from "@/generated/prisma/enums";
import { describeUnexpectedError } from "@/modules/consultations/actions/action-result";
import type { FieldDefinition, FormDefinitionV1 } from "../definition/schema";
import { asFieldValues, retiredKeys, type FieldValues } from "../definition/values";
import { getFieldLabelIndex, getFormVersion, getPublishedForm } from "./form.service";

/** The form a screen renders for editing: the current published version. */
export type RenderedFormData = { versionId: string; definition: FormDefinitionV1 };

/** Everything a screen needs to show a record's configurable fields. */
export type RecordFieldsData = {
  values: FieldValues;
  /** The version to read the values with (labels of that time); null = none recorded. */
  definition: FormDefinitionV1 | null;
  /** Labels of stored keys `definition` doesn't have (retired fields). */
  retired: Map<string, FieldDefinition>;
};

/**
 * The current form of `scope`, or null when it can't be loaded (the screen
 * still renders its core fields; saving configurable fields isn't offered).
 */
export async function loadCurrentForm(scope: FormScope): Promise<RenderedFormData | null> {
  try {
    const form = await getPublishedForm(scope);
    return { versionId: form.id, definition: form.definition };
  } catch (error) {
    console.error("[forms] couldn't load the current form", { scope, ...describeUnexpectedError(error) });
    return null;
  }
}

/**
 * The form an existing record is edited with: the version it was started with (Gustavo: a
 * draft keeps its form, like its captured labels, and is checked against it to close), or the
 * current one when it recorded none. null when it can't be loaded.
 */
export async function loadRecordForm(scope: FormScope, versionId: string | null): Promise<RenderedFormData | null> {
  if (!versionId) return loadCurrentForm(scope);
  try {
    const version = await getFormVersion(versionId);
    return version ? { versionId: version.id, definition: version.definition } : loadCurrentForm(scope);
  } catch (error) {
    console.error("[forms] couldn't load the record's form", { scope, ...describeUnexpectedError(error) });
    return null;
  }
}

/**
 * A record's values with the definition to read them with: `versionId` (the
 * record's own version) or, when given, `readWith` (e.g. the current form an
 * open draft is edited with). Retired keys get their last known label.
 */
export async function loadRecordFields(
  scope: FormScope,
  stored: unknown,
  versionId: string | null,
  readWith?: FormDefinitionV1 | null,
): Promise<RecordFieldsData> {
  const values = asFieldValues(stored);
  let definition = readWith ?? null;
  if (!definition && versionId) definition = (await getFormVersion(versionId))?.definition ?? null;
  const retired = new Map<string, FieldDefinition>();
  const missing = definition ? retiredKeys(definition, values) : Object.keys(values);
  if (missing.length > 0) {
    const index = (await getFieldLabelIndex())[scope];
    for (const key of missing) {
      const field = index.get(key);
      if (field) retired.set(key, field);
    }
  }
  return { values, definition, retired };
}
