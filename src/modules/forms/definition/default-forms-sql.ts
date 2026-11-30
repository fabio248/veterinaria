/**
 * SQL of the seed migration for the default forms (see
 * scripts/generate-default-forms-migration.mts). Pure: string building only.
 */
import { allFields, formSchemaV1, type FormDefinitionV1 } from "./schema";
import { changesForAudit, diffDefinitions } from "./changes";
import {
  DEFAULT_CONSULTATION_FORM,
  DEFAULT_CONSULTATION_FORM_NAME,
  DEFAULT_PATIENT_FORM,
  DEFAULT_PATIENT_FORM_NAME,
} from "./default-forms";

const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;
const json = (value: unknown) => `${literal(JSON.stringify(value))}::jsonb`;

function formSql(scope: "CONSULTATION" | "PATIENT", name: string, definition: FormDefinitionV1): string {
  formSchemaV1.parse(definition);
  const fieldKeys = allFields(definition)
    .map((field) => `  ((SELECT "id" FROM "form_definitions" WHERE "scope" = '${scope}'), ${literal(field.key)}, ${literal(field.type)})`)
    .join(",\n");
  const audit = changesForAudit(diffDefinitions(null, definition));
  return `-- ${name} (${scope})
INSERT INTO "form_definitions" ("id", "scope", "name", "updatedAt")
VALUES (gen_random_uuid()::text, '${scope}', ${literal(name)}, CURRENT_TIMESTAMP);

INSERT INTO "form_versions" ("id", "formId", "number", "status", "definition", "publishedAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 1, 'PUBLISHED', ${json(definition)}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "form_definitions" WHERE "scope" = '${scope}';

INSERT INTO "form_field_keys" ("formId", "key", "type") VALUES
${fieldKeys};

INSERT INTO "audit_logs" ("id", "action", "entityType", "entityId", "changes")
SELECT gen_random_uuid()::text, 'CREATE', 'FormVersion', v."id", ${json(audit)}
FROM "form_versions" v JOIN "form_definitions" f ON f."id" = v."formId"
WHERE f."scope" = '${scope}' AND v."number" = 1;
`;
}

export function renderDefaultFormsMigration(): string {
  return `-- Version 1 of the two configurable forms, published by the system (no actor).
-- Generated from src/modules/forms/definition/default-forms.ts by
-- scripts/generate-default-forms-migration.mts; a unit test keeps them in sync.
-- Mirrors the clinic's real Google Form (spec field-inventory.md). Admins change
-- the forms in the builder; this migration never runs again.

${formSql("CONSULTATION", DEFAULT_CONSULTATION_FORM_NAME, DEFAULT_CONSULTATION_FORM)}
${formSql("PATIENT", DEFAULT_PATIENT_FORM_NAME, DEFAULT_PATIENT_FORM)}`;
}
