import "server-only";

import type { FormScope } from "@/generated/prisma/enums";
import type { FieldDefinition } from "@/modules/forms/definition/schema";
import { asFieldValues, retiredKeys } from "@/modules/forms/definition/values";
import { getFieldLabelIndex, getFormVersions } from "@/modules/forms/service/form.service";
import type { FieldsSource } from "../view/fields-view";

type StoredFields = { fieldValues: unknown; formVersionId: string | null };

/**
 * The configurable fields of many records of one form, each read with the version it was
 * captured with (one query for all versions). Same result as `loadRecordFields`, per record.
 */
export async function loadFieldsForRecords(scope: FormScope, records: readonly StoredFields[]): Promise<FieldsSource[]> {
  const versions = await getFormVersions(records.map((record) => record.formVersionId));
  let index: Map<string, FieldDefinition> | null = null;
  const sources: FieldsSource[] = [];
  for (const record of records) {
    const values = asFieldValues(record.fieldValues);
    const definition = record.formVersionId ? (versions.get(record.formVersionId)?.definition ?? null) : null;
    const missing = definition ? retiredKeys(definition, values) : Object.keys(values);
    const retired = new Map<string, FieldDefinition>();
    if (missing.length > 0) {
      index ??= (await getFieldLabelIndex())[scope];
      for (const key of missing) {
        const field = index.get(key);
        if (field) retired.set(key, field);
      }
    }
    sources.push({ values, definition, retired });
  }
  return sources;
}
