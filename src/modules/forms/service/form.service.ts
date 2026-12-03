import "server-only";
import { cache } from "react";
import { z } from "zod";
import { FormScope, FormVersionStatus } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { auditedCreate, auditedDeactivate, auditedUpdate, runAudited } from "@/lib/audit/audited";
import type { AuditTx } from "@/lib/audit/types";
import { can, ForbiddenError } from "@/lib/auth/authorize";
import type { SessionUser } from "@/lib/auth/types";
import { FORMS_PERMISSION } from "../constants";
import { changesForAudit, diffDefinitions } from "../definition/changes";
import { allFields, formSchemaV1, parseStoredDefinition, type FieldDefinition, type FormDefinitionV1 } from "../definition/schema";
import {
  FormNotADraftError,
  FormNotFoundError,
  FormNothingToPublishError,
  FormStaleVersionError,
  FormTypeConflictError,
  FormValidationError,
  fromFormAuditError,
} from "../errors";
import { formRepository, type FormVersionRow } from "../repository/form.repository";
import type { BuilderState, FormVersionView, PublishResult, RetiredField } from "../types";

/*
 * Forms service: the configurable forms of the dynamic expediente.
 *
 * Reading forms needs no permission of its own (whoever may read or write a
 * consultation or patient may see the form it is rendered with). Designing
 * them needs FORMS_PERMISSION, checked first in every builder operation.
 * Writes run in runAudited; publishing logs a PUBLISH row listing the changed
 * questions in words (changesForAudit).
 */

function authorize(actor: SessionUser): void {
  if (!can(actor, FORMS_PERMISSION)) throw new ForbiddenError(FORMS_PERMISSION);
}

function toView(row: FormVersionRow): FormVersionView {
  return {
    id: row.id,
    formId: row.formId,
    scope: row.form.scope,
    number: row.number,
    status: row.status,
    version: row.version,
    definition: parseStoredDefinition(row.definition),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    publishedBy: row.publishedBy?.name ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function runFormWrite<T>(fn: (tx: AuditTx) => Promise<T>): Promise<T> {
  try {
    return await runAudited(fn);
  } catch (error) {
    throw fromFormAuditError(error);
  }
}

function parse<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) throw FormValidationError.fromZod(result.error);
  return result.data;
}

const scopeSchema = z.enum(FormScope, { error: "Formulario desconocido." });
const versionRefShape = {
  versionId: z.uuid({ error: "Borrador inválido." }),
  expectedVersion: z.number().int().min(1),
};
const saveDraftSchema = z.strictObject({ ...versionRefShape, definition: z.unknown() });
const versionRefSchema = z.strictObject(versionRefShape);

// ---------------------------------------------------------------------------
// Reads (used to render records)
// ---------------------------------------------------------------------------

/** The current published version of a form. Cached per request. */
export const getPublishedForm = cache(async (scope: FormScope): Promise<FormVersionView> => {
  const row = await formRepository.findLatestPublished(scope);
  if (!row) throw new FormNotFoundError();
  return toView(row);
});

/** Specific versions by id (records are read with the version they were captured with). */
export async function getFormVersions(ids: (string | null | undefined)[]): Promise<Map<string, FormVersionView>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const rows = await formRepository.findVersions(unique);
  return new Map(rows.map((row) => [row.id, toView(row)]));
}

export async function getFormVersion(id: string | null | undefined): Promise<FormVersionView | null> {
  if (!id) return null;
  return (await getFormVersions([id])).get(id) ?? null;
}

/**
 * Labels of every field ever published, per scope: key → its most recent
 * definition. The bitácora uses it to show «Coloración de mucosas: Rosadas»
 * instead of `fieldValues.coloracion_mucosas: rosadas`. Options of older
 * versions are merged in, so a retired option still has its label.
 */
export const getFieldLabelIndex = cache(async (): Promise<Record<FormScope, Map<string, FieldDefinition>>> => {
  const rows = await formRepository.listAllPublished();
  const index: Record<FormScope, Map<string, FieldDefinition>> = { CONSULTATION: new Map(), PATIENT: new Map() };
  for (const row of rows) {
    const map = index[row.form.scope];
    for (const field of allFields(parseStoredDefinition(row.definition))) {
      const known = map.get(field.key);
      if (!known) {
        map.set(field.key, { ...field, options: field.options ? [...field.options] : undefined });
        continue;
      }
      // Rows come newest first: keep the newest label, add options only older versions had.
      const options = known.options ?? [];
      for (const option of field.options ?? []) {
        if (!options.some((existing) => existing.key === option.key)) options.push(option);
      }
      if (options.length > 0) known.options = options;
    }
  }
  return index;
});

// ---------------------------------------------------------------------------
// Builder (FORMS_PERMISSION)
// ---------------------------------------------------------------------------

function retiredFields(published: FormVersionRow[], current: FormDefinitionV1): RetiredField[] {
  const currentKeys = new Set(allFields(current).map((field) => field.key));
  const retired = new Map<string, RetiredField>();
  for (const row of published) {
    for (const field of allFields(parseStoredDefinition(row.definition))) {
      if (!currentKeys.has(field.key) && !retired.has(field.key)) retired.set(field.key, { field, lastVersion: row.number });
    }
  }
  return [...retired.values()];
}

/** Everything the builder screen shows for one form. */
export async function getBuilderState(actor: SessionUser, scopeInput: unknown): Promise<BuilderState> {
  authorize(actor);
  const scope = parse(scopeSchema, scopeInput);
  const form = await formRepository.findForm(scope);
  if (!form) throw new FormNotFoundError();

  const [published, draft, keyTypes, openDrafts] = await Promise.all([
    formRepository.listPublished(scope),
    formRepository.findOpenDraft(scope),
    formRepository.fieldKeyTypes(form.id),
    scope === FormScope.CONSULTATION ? formRepository.countOpenConsultationDrafts() : Promise.resolve(0),
  ]);
  if (published.length === 0) throw new FormNotFoundError();
  const latest = toView(published[0]);
  const draftView = draft ? toView(draft) : null;

  return {
    scope,
    name: form.name,
    published: latest,
    draft: draftView,
    publishedKeyTypes: Object.fromEntries(keyTypes.map((row) => [row.key, row.type])),
    retired: retiredFields(published, draftView?.definition ?? latest.definition),
    openDrafts,
  };
}

/**
 * Opens the form's draft: the existing one, or a new one copied from the
 * current published version. Idempotent: two admins opening the builder get
 * the same draft (form row lock + one-open-draft index).
 */
export async function startDraft(actor: SessionUser, scopeInput: unknown): Promise<FormVersionView> {
  authorize(actor);
  const scope = parse(scopeSchema, scopeInput);
  return runFormWrite(async (tx) => {
    const form = await formRepository.findForm(scope, tx);
    if (!form) throw new FormNotFoundError();
    await formRepository.lockForm(tx, form.id);
    const existing = await formRepository.findOpenDraft(scope, tx);
    if (existing) return toView(existing);

    const published = await formRepository.findLatestPublished(scope, tx);
    if (!published) throw new FormNotFoundError();
    const created = await auditedCreate(tx, { actor }, "FormVersion", {
      formId: form.id,
      number: await formRepository.nextNumber(tx, form.id),
      status: FormVersionStatus.DRAFT,
      definition: published.definition as Prisma.InputJsonValue,
    });
    return toView((await formRepository.findVersion(created.id, tx))!);
  });
}

/** Keys whose type differs from the type they were first published with. */
function typeConflicts(definition: FormDefinitionV1, keyTypes: { key: string; type: string }[]): string[] {
  const known = new Map(keyTypes.map((row) => [row.key, row.type]));
  return allFields(definition)
    .filter((field) => known.has(field.key) && known.get(field.key) !== field.type)
    .map((field) => field.key);
}

async function lockDraft(tx: AuditTx, versionId: string, expectedVersion: number): Promise<FormVersionRow> {
  const rows = await tx.$queryRaw<{ status: FormVersionStatus; version: number; deletedAt: Date | null }[]>`
    SELECT "status", "version", "deletedAt" FROM "form_versions" WHERE "id" = ${versionId} FOR UPDATE`;
  const row = rows[0];
  if (!row) throw new FormNotFoundError();
  if (row.status !== FormVersionStatus.DRAFT || row.deletedAt) throw new FormNotADraftError();
  if (row.version !== expectedVersion) throw new FormStaleVersionError(row.version);
  return (await formRepository.findVersion(versionId, tx))!;
}

/**
 * Saves the whole draft definition (the builder autosaves). Validated with
 * the meta-schema; a key may not change the type it was published with.
 */
export async function saveDraft(actor: SessionUser, input: unknown): Promise<FormVersionView> {
  authorize(actor);
  const { versionId, expectedVersion, definition: raw } = parse(saveDraftSchema, input);
  const definition = parse(formSchemaV1, raw);

  return runFormWrite(async (tx) => {
    const draft = await lockDraft(tx, versionId, expectedVersion);
    const conflicts = typeConflicts(definition, await formRepository.fieldKeyTypes(draft.formId, tx));
    if (conflicts.length > 0) throw new FormTypeConflictError(conflicts);

    await auditedUpdate(tx, { actor }, "FormVersion", versionId, { definition: definition as Prisma.InputJsonValue }, { expectedVersion });
    return toView((await formRepository.findVersion(versionId, tx))!);
  });
}

/**
 * Publishes the draft: it becomes the current form and immutable. New keys
 * enter the registry. Logs PUBLISH with one readable entry per change.
 */
export async function publishDraft(actor: SessionUser, input: unknown): Promise<PublishResult> {
  authorize(actor);
  const { versionId, expectedVersion } = parse(versionRefSchema, input);

  return runFormWrite(async (tx) => {
    const draft = await lockDraft(tx, versionId, expectedVersion);
    await formRepository.lockForm(tx, draft.formId);
    const definition = parse(formSchemaV1, draft.definition);
    const current = await formRepository.findLatestPublished(draft.form.scope, tx);
    const changes = diffDefinitions(current ? parseStoredDefinition(current.definition) : null, definition);
    if (changes.length === 0) throw new FormNothingToPublishError();

    const keyTypes = await formRepository.fieldKeyTypes(draft.formId, tx);
    const conflicts = typeConflicts(definition, keyTypes);
    if (conflicts.length > 0) throw new FormTypeConflictError(conflicts);
    await formRepository.registerFieldKeys(
      tx,
      draft.formId,
      allFields(definition).map((field) => ({ key: field.key, type: field.type })),
    );

    await auditedUpdate(
      tx,
      { actor },
      "FormVersion",
      versionId,
      { status: FormVersionStatus.PUBLISHED, publishedAt: new Date(), publishedById: actor.id },
      { expectedVersion, action: "PUBLISH", changes: changesForAudit(changes) },
    );
    return { published: toView((await formRepository.findVersion(versionId, tx))!), changes };
  });
}

/** Discards the draft (kept, marked deleted). The published form is untouched. */
export async function discardDraft(actor: SessionUser, input: unknown): Promise<void> {
  authorize(actor);
  const { versionId, expectedVersion } = parse(versionRefSchema, input);
  await runFormWrite(async (tx) => {
    await lockDraft(tx, versionId, expectedVersion);
    await auditedDeactivate(tx, { actor }, "FormVersion", versionId, { expectedVersion });
  });
}

/** The published consultation / patient form a new record is captured with (by id), checked to be of `scope`. */
export async function requirePublishedVersion(tx: AuditTx, scope: FormScope, versionId: string): Promise<FormVersionView | null> {
  const row = await formRepository.findVersion(versionId, tx);
  if (!row || row.form.scope !== scope || row.status !== FormVersionStatus.PUBLISHED) return null;
  return toView(row);
}

/**
 * Inside a write: the published version `id` of `scope`, or the current one
 * when `id` is null. Returns null when `id` isn't a published version of that
 * form (the caller reports it as invalid input).
 */
export async function resolvePublishedVersion(tx: AuditTx, scope: FormScope, id: string | null): Promise<FormVersionView | null> {
  if (id) return requirePublishedVersion(tx, scope, id);
  const latest = await formRepository.findLatestPublished(scope, tx);
  return latest ? toView(latest) : null;
}

/** id → { number, form name } of every form version (bitácora: «Consulta», versión 2). */
export const getFormVersionNames = cache(async (): Promise<Map<string, { number: number; name: string }>> => {
  const rows = await formRepository.listVersionNames();
  return new Map(rows.map((row) => [row.id, { number: row.number, name: row.form.name }]));
});
