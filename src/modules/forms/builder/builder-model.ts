/**
 * Editing operations of the form builder: pure functions from a definition to
 * the next one. The builder screen keeps an undo stack of their results and
 * autosaves the latest. Shared rules:
 *
 * - Keys of published fields and options never change (old records point at
 *   them); their labels do. A field or option that was never published is
 *   free: its key follows its label until the first publish.
 * - «Retirar» removes a question from the next version only; the values it
 *   holds in old records are kept and still shown.
 * - A published field can't change type in place: «Reemplazar» retires it
 *   and adds a new one with the same question.
 */
import { CHOICE_TYPES, FIELD_TYPE, FORM_LIMITS, OPTION_KEY_PATTERN, type FieldType } from "../constants";
import { slugifyKey, uniqueKey, usedKeys } from "../definition/changes";
import type { FieldDefinition, FieldOption, FormDefinitionV1, FormSection } from "../definition/schema";

export type BuilderContext = {
  /** key → type of every key ever published (never reusable, types fixed). */
  publishedKeyTypes: Readonly<Record<string, string>>;
  /** Option keys published per field key (their keys are fixed). */
  publishedOptionKeys: Readonly<Record<string, readonly string[]>>;
};

export const NEW_FIELD_LABEL = "Pregunta sin título";
export const NEW_SECTION_TITLE = "Sección sin título";

export function isPublishedKey(ctx: BuilderContext, key: string): boolean {
  return Object.hasOwn(ctx.publishedKeyTypes, key);
}

function takenKeys(definition: FormDefinitionV1, ctx: BuilderContext, except?: string): Set<string> {
  const taken = usedKeys(definition);
  for (const key of Object.keys(ctx.publishedKeyTypes)) taken.add(key);
  if (except) taken.delete(except);
  return taken;
}

function mapField(definition: FormDefinitionV1, key: string, fn: (field: FieldDefinition) => FieldDefinition): FormDefinitionV1 {
  return {
    ...definition,
    sections: definition.sections.map((section) => ({
      ...section,
      fields: section.fields.map((field) => (field.key === key ? fn(field) : field)),
    })),
  };
}

export function findField(definition: FormDefinitionV1, key: string): { field: FieldDefinition; section: FormSection; index: number } | null {
  for (const section of definition.sections) {
    const index = section.fields.findIndex((field) => field.key === key);
    if (index >= 0) return { field: section.fields[index], section, index };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

function optionKey(label: string, taken: Set<string>): string {
  const slug = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, FORM_LIMITS.keyLength - 4);
  const base = OPTION_KEY_PATTERN.test(slug) ? slug : "opcion";
  return uniqueKey(base, taken);
}

function withoutExclusive(option: FieldOption): FieldOption {
  return { key: option.key, label: option.label };
}

function defaultOptions(): FieldOption[] {
  return [
    { key: "opcion_1", label: "Opción 1" },
    { key: "opcion_2", label: "Opción 2" },
  ];
}

/** Adds one option per non-empty line (Google Forms: paste a list). */
export function addOptions(definition: FormDefinitionV1, fieldKey: string, labels: string[]): FormDefinitionV1 {
  return mapField(definition, fieldKey, (field) => {
    const options = [...(field.options ?? [])];
    const taken = new Set(options.map((option) => option.key));
    for (const raw of labels) {
      const label = raw.trim().slice(0, FORM_LIMITS.optionLabelLength);
      if (!label || options.length >= FORM_LIMITS.optionsPerField) continue;
      const key = optionKey(label, taken);
      taken.add(key);
      options.push({ key, label });
    }
    return { ...field, options };
  });
}

/** Renames an option. An unpublished option's key follows its label. */
export function renameOption(definition: FormDefinitionV1, ctx: BuilderContext, fieldKey: string, key: string, label: string): FormDefinitionV1 {
  const fixed = new Set(ctx.publishedOptionKeys[fieldKey] ?? []);
  return mapField(definition, fieldKey, (field) => ({
    ...field,
    options: (field.options ?? []).map((option) => {
      if (option.key !== key) return option;
      if (fixed.has(key) || !label.trim()) return { ...option, label };
      const taken = new Set((field.options ?? []).filter((other) => other.key !== key).map((other) => other.key));
      return { ...option, key: optionKey(label, taken), label };
    }),
  }));
}

export function removeOption(definition: FormDefinitionV1, fieldKey: string, key: string): FormDefinitionV1 {
  return mapField(definition, fieldKey, (field) => ({ ...field, options: (field.options ?? []).filter((option) => option.key !== key) }));
}

export function moveOption(definition: FormDefinitionV1, fieldKey: string, key: string, delta: -1 | 1): FormDefinitionV1 {
  return mapField(definition, fieldKey, (field) => {
    const options = [...(field.options ?? [])];
    const index = options.findIndex((option) => option.key === key);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= options.length) return field;
    [options[index], options[target]] = [options[target], options[index]];
    return { ...field, options };
  });
}

/** «Ninguna / No se realizó»: at most one exclusive option, only on multiselect. */
export function setExclusiveOption(definition: FormDefinitionV1, fieldKey: string, key: string | null): FormDefinitionV1 {
  return mapField(definition, fieldKey, (field) => ({
    ...field,
    options: (field.options ?? []).map((option) => (option.key === key ? { ...option, exclusive: true } : withoutExclusive(option))),
  }));
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

/** Clears properties that don't belong to `type` and adds its defaults. */
function shapeFor(field: FieldDefinition, type: FieldType): FieldDefinition {
  const base: FieldDefinition = { key: field.key, type, label: field.label, help: field.help, required: field.required };
  if (type === FIELD_TYPE.NUMBER) return { ...base, unit: field.unit, integer: field.integer, quickPicks: field.quickPicks };
  if (CHOICE_TYPES.has(type)) {
    const options = (field.options?.length ?? 0) >= 2 ? field.options : defaultOptions();
    return {
      ...base,
      options: type === FIELD_TYPE.SELECT ? options?.map(withoutExclusive) : options,
      allowOther: field.allowOther,
    };
  }
  if (type === FIELD_TYPE.BOOLEAN) return { ...base, detailWhenYes: field.detailWhenYes };
  return base;
}

export function newField(definition: FormDefinitionV1, ctx: BuilderContext, type: FieldType, label = NEW_FIELD_LABEL): FieldDefinition {
  const key = uniqueKey(slugifyKey(label, "pregunta"), takenKeys(definition, ctx));
  return shapeFor({ key, type, label, required: false }, type);
}

/** Inserts `field` in `sectionKey` after `afterKey` (or at the end). */
export function insertField(definition: FormDefinitionV1, sectionKey: string, field: FieldDefinition, afterKey?: string | null): FormDefinitionV1 {
  return {
    ...definition,
    sections: definition.sections.map((section) => {
      if (section.key !== sectionKey) return section;
      const fields = [...section.fields];
      const index = afterKey ? fields.findIndex((item) => item.key === afterKey) : -1;
      fields.splice(index >= 0 ? index + 1 : fields.length, 0, field);
      return { ...section, fields };
    }),
  };
}

/**
 * Updates a field. Changing the label of a never-published field re-derives
 * its key, so keys stay readable («coloracion_mucosas»); published keys stay.
 */
export function updateField(
  definition: FormDefinitionV1,
  ctx: BuilderContext,
  key: string,
  patch: Partial<Omit<FieldDefinition, "key" | "type">>,
): { definition: FormDefinitionV1; key: string } {
  let nextKey = key;
  if (patch.label !== undefined && !isPublishedKey(ctx, key) && patch.label.trim()) {
    nextKey = uniqueKey(slugifyKey(patch.label, "pregunta"), takenKeys(definition, ctx, key));
  }
  const next = mapField(definition, key, (field) => {
    const updated = { ...field, ...patch, key: nextKey };
    for (const [name, value] of Object.entries(updated)) {
      if (value === undefined || value === "") delete (updated as Record<string, unknown>)[name];
    }
    return updated as FieldDefinition;
  });
  return { definition: next, key: nextKey };
}

/** Whether `key` can change type in place (never published). */
export function canChangeTypeInPlace(ctx: BuilderContext, key: string): boolean {
  return !isPublishedKey(ctx, key);
}

/** Changes the type of a never-published field, adapting its settings. */
export function changeType(definition: FormDefinitionV1, ctx: BuilderContext, key: string, type: FieldType): FormDefinitionV1 {
  if (!canChangeTypeInPlace(ctx, key)) throw new Error("A published field can't change type; replace it.");
  return mapField(definition, key, (field) => shapeFor(field, type));
}

/**
 * «Reemplazar pregunta»: the published field leaves the form (its answers stay
 * in old records) and a new one with the same question and the new type takes
 * its place. Returns the new key.
 */
export function replaceField(definition: FormDefinitionV1, ctx: BuilderContext, key: string, type: FieldType): { definition: FormDefinitionV1; key: string } {
  const found = findField(definition, key);
  if (!found) return { definition, key };
  const withoutOld = retireField(definition, key);
  const replacement = shapeFor({ ...newField(withoutOld, ctx, type, found.field.label), help: found.field.help, required: found.field.required }, type);
  const fields = [...found.section.fields];
  fields.splice(found.index, 1, replacement);
  return {
    definition: { ...definition, sections: definition.sections.map((section) => (section.key === found.section.key ? { ...section, fields } : section)) },
    key: replacement.key,
  };
}

export function duplicateField(definition: FormDefinitionV1, ctx: BuilderContext, key: string): { definition: FormDefinitionV1; key: string } {
  const found = findField(definition, key);
  if (!found) return { definition, key };
  const label = `${found.field.label} (copia)`.slice(0, FORM_LIMITS.labelLength);
  const copy: FieldDefinition = { ...structuredClone(found.field), key: uniqueKey(slugifyKey(label, "pregunta"), takenKeys(definition, ctx)), label };
  return { definition: insertField(definition, found.section.key, copy, key), key: copy.key };
}

/** Removes the question from the next version. Answers in old records are kept. */
export function retireField(definition: FormDefinitionV1, key: string): FormDefinitionV1 {
  return { ...definition, sections: definition.sections.map((section) => ({ ...section, fields: section.fields.filter((field) => field.key !== key) })) };
}

/** Brings a retired field back with its key (its old answers show again). */
export function restoreField(definition: FormDefinitionV1, field: FieldDefinition, sectionKey: string): FormDefinitionV1 {
  if (findField(definition, field.key)) return definition;
  return insertField(definition, sectionKey, structuredClone(field));
}

/** Moves a field one place up / down, crossing into the neighbouring section at the edges. */
export function moveField(definition: FormDefinitionV1, key: string, delta: -1 | 1): FormDefinitionV1 {
  const found = findField(definition, key);
  if (!found) return definition;
  const sectionIndex = definition.sections.indexOf(found.section);
  const target = found.index + delta;
  if (target >= 0 && target < found.section.fields.length) {
    const fields = [...found.section.fields];
    [fields[found.index], fields[target]] = [fields[target], fields[found.index]];
    return { ...definition, sections: definition.sections.map((section, i) => (i === sectionIndex ? { ...section, fields } : section)) };
  }
  const neighbour = definition.sections[sectionIndex + delta];
  if (!neighbour) return definition;
  const without = retireField(definition, key);
  return {
    ...without,
    sections: without.sections.map((section) =>
      section.key !== neighbour.key ? section : { ...section, fields: delta === 1 ? [found.field, ...section.fields] : [...section.fields, found.field] },
    ),
  };
}

/** Drag and drop: puts `key` at `index` of `sectionKey`. */
export function placeField(definition: FormDefinitionV1, key: string, sectionKey: string, index: number): FormDefinitionV1 {
  const found = findField(definition, key);
  if (!found) return definition;
  const without = retireField(definition, key);
  return {
    ...without,
    sections: without.sections.map((section) => {
      if (section.key !== sectionKey) return section;
      const fields = [...section.fields];
      fields.splice(Math.max(0, Math.min(index, fields.length)), 0, found.field);
      return { ...section, fields };
    }),
  };
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export function addSection(definition: FormDefinitionV1, ctx: BuilderContext, afterKey?: string | null, title = NEW_SECTION_TITLE): { definition: FormDefinitionV1; key: string } {
  const key = uniqueKey(slugifyKey(title, "seccion"), takenKeys(definition, ctx));
  const sections = [...definition.sections];
  const index = afterKey ? sections.findIndex((section) => section.key === afterKey) : -1;
  sections.splice(index >= 0 ? index + 1 : sections.length, 0, { key, title, fields: [] });
  return { definition: { ...definition, sections }, key };
}

export function updateSection(definition: FormDefinitionV1, key: string, patch: { title?: string; description?: string }): FormDefinitionV1 {
  return {
    ...definition,
    sections: definition.sections.map((section) => {
      if (section.key !== key) return section;
      const next = { ...section, ...patch };
      if (!next.description) delete next.description;
      return next;
    }),
  };
}

export function moveSection(definition: FormDefinitionV1, key: string, delta: -1 | 1): FormDefinitionV1 {
  const sections = [...definition.sections];
  const index = sections.findIndex((section) => section.key === key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= sections.length) return definition;
  [sections[index], sections[target]] = [sections[target], sections[index]];
  return { ...definition, sections };
}

/** Retires a section and every question in it (old answers are kept). */
export function retireSection(definition: FormDefinitionV1, key: string): FormDefinitionV1 {
  return { ...definition, sections: definition.sections.filter((section) => section.key !== key) };
}

export function duplicateSection(definition: FormDefinitionV1, ctx: BuilderContext, key: string): { definition: FormDefinitionV1; key: string } {
  const section = definition.sections.find((item) => item.key === key);
  if (!section) return { definition, key };
  let next = addSection(definition, ctx, key, `${section.title} (copia)`.slice(0, FORM_LIMITS.labelLength));
  for (const field of section.fields) {
    const label = field.label;
    const copy: FieldDefinition = { ...structuredClone(field), key: uniqueKey(slugifyKey(label, "pregunta"), takenKeys(next.definition, ctx)) };
    next = { definition: insertField(next.definition, next.key, copy), key: next.key };
  }
  return next;
}

/** Option keys of the published definition, per field (they can't change). */
export function publishedOptionKeys(published: FormDefinitionV1): Record<string, string[]> {
  return Object.fromEntries(
    published.sections.flatMap((section) => section.fields).map((field) => [field.key, (field.options ?? []).map((option) => option.key)]),
  );
}
