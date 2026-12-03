import "server-only";
import { capturedVersions } from "../audit/captured-versions";
import { fieldsByKey, type FieldDefinition } from "../definition/schema";
import { formRepository } from "../repository/form.repository";
import { getFormVersions } from "./form.service";

/** Field definitions a bitácora row's configurable values were captured with (null = version unknown). */
export type CapturedFields = {
  /** For the row's old values («Antes»). */
  before: ReadonlyMap<string, FieldDefinition> | null;
  /** For the row's new values («Después») and the field's label. */
  after: ReadonlyMap<string, FieldDefinition> | null;
};

const FIELD_VALUES = "fieldValues.";
/** Records whose configurable fields are logged per field. */
const RECORDS_WITH_FIELDS = ["Consultation", "Patient"] as const;

type Entry = { id: string; entityType: string; entityId: string; changes: unknown };

function hasFieldValues(changes: unknown): boolean {
  return changes !== null && typeof changes === "object" && Object.keys(changes).some((key) => key.startsWith(FIELD_VALUES));
}

/**
 * For the bitácora rows that change configurable fields: the field definitions
 * of the form version each value was captured with, so a field renamed later
 * still reads as it was asked (Gustavo, round 6). Rows whose version can't be
 * told are left out; the page then falls back to the current labels.
 */
export async function loadCapturedFields(entries: readonly Entry[]): Promise<Map<string, CapturedFields>> {
  const relevant = entries.filter((entry) => (RECORDS_WITH_FIELDS as readonly string[]).includes(entry.entityType) && hasFieldValues(entry.changes));
  if (relevant.length === 0) return new Map();

  const histories = await Promise.all(
    RECORDS_WITH_FIELDS.map((entityType) =>
      formRepository.auditHistory(entityType, [...new Set(relevant.filter((entry) => entry.entityType === entityType).map((entry) => entry.entityId))]),
    ),
  );
  const versionsByRow = capturedVersions(histories.flat());
  const versionIds = [...versionsByRow.values()].flatMap((versions) => [versions.before, versions.after]);
  const definitions = await getFormVersions(versionIds);
  const fieldsOf = (versionId: string | null) => {
    const version = versionId ? definitions.get(versionId) : undefined;
    return version ? fieldsByKey(version.definition) : null;
  };

  const result = new Map<string, CapturedFields>();
  for (const entry of relevant) {
    const versions = versionsByRow.get(entry.id);
    if (!versions) continue;
    result.set(entry.id, { before: fieldsOf(versions.before), after: fieldsOf(versions.after) });
  }
  return result;
}
