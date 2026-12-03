/**
 * What changed between two versions of a form, in words: the publish review
 * («3 preguntas nuevas, 1 retirada…») and the PUBLISH row of the bitácora.
 * Pure, shared with the browser.
 */
import { CHOICE_TYPES, FIELD_KEY_PATTERN, FIELD_TYPE, FIELD_TYPE_LABEL, FORM_LIMITS } from "../constants";
import { allFields, type FieldDefinition, type FormDefinitionV1 } from "./schema";

export const FORM_CHANGE_KIND = {
  ADDED: "added",
  RETIRED: "retired",
  CHANGED: "changed",
  SECTION_ADDED: "section_added",
  SECTION_RETIRED: "section_retired",
  SECTION_CHANGED: "section_changed",
  REORDERED: "reordered",
} as const;
export type FormChangeKind = (typeof FORM_CHANGE_KIND)[keyof typeof FORM_CHANGE_KIND];

export type FormChange = {
  kind: FormChangeKind;
  /** Field or section key. */
  key: string;
  /** Readable subject, e.g. «Coloración de mucosas». */
  subject: string;
  /** Readable description before / after (null when it didn't exist). */
  from: string | null;
  to: string | null;
  /** For CHANGED: which aspects changed, e.g. ["pregunta", "obligatoria"]. */
  details?: string[];
};

/** One line describing a field, used as the before / after text of the bitácora. */
export function describeField(field: FieldDefinition, sectionTitle?: string): string {
  const parts = [`«${field.label}»`, FIELD_TYPE_LABEL[field.type], field.required ? "obligatoria" : "opcional"];
  if (sectionTitle) parts.push(`sección «${sectionTitle}»`);
  if (field.help) parts.push(`ayuda: «${field.help}»`);
  if (field.type === FIELD_TYPE.NUMBER) {
    if (field.unit) parts.push(`unidad: ${field.unit}`);
    if (field.integer) parts.push("entero");
    if (field.quickPicks?.length) parts.push(`accesos rápidos: ${field.quickPicks.join(", ")}`);
  }
  if (CHOICE_TYPES.has(field.type)) {
    const options = (field.options ?? []).map((option) => (option.exclusive ? `${option.label} (excluye las demás)` : option.label));
    parts.push(`opciones: ${options.join(" · ")}${field.allowOther ? " · Otro" : ""}`);
  }
  if (field.detailWhenYes) parts.push(`si es Sí pide «${field.detailWhenYes.label}»`);
  return parts.join("; ");
}

function located(definition: FormDefinitionV1) {
  const fields = new Map<string, { field: FieldDefinition; section: string; index: number }>();
  let index = 0;
  for (const section of definition.sections) {
    for (const field of section.fields) fields.set(field.key, { field, section: section.title, index: index++ });
  }
  return fields;
}

function changedAspects(before: FieldDefinition, after: FieldDefinition, sectionBefore: string, sectionAfter: string): string[] {
  const aspects: string[] = [];
  if (before.label !== after.label) aspects.push("pregunta");
  if ((before.help ?? "") !== (after.help ?? "")) aspects.push("ayuda");
  if (before.required !== after.required) aspects.push(after.required ? "ahora obligatoria" : "ahora opcional");
  if (sectionBefore !== sectionAfter) aspects.push("sección");
  const rest = (field: FieldDefinition) =>
    JSON.stringify([field.unit, field.integer, field.min, field.max, field.quickPicks, field.allowOther, field.detailWhenYes]);
  if (JSON.stringify(before.options ?? []) !== JSON.stringify(after.options ?? [])) aspects.push("opciones");
  if (rest(before) !== rest(after)) aspects.push("configuración");
  return aspects;
}

/** Changes from `before` (null = first version) to `after`. */
export function diffDefinitions(before: FormDefinitionV1 | null, after: FormDefinitionV1): FormChange[] {
  const changes: FormChange[] = [];
  const previousSections = new Map((before?.sections ?? []).map((section) => [section.key, section]));
  const nextSections = new Map(after.sections.map((section) => [section.key, section]));

  for (const section of after.sections) {
    const previous = previousSections.get(section.key);
    if (!previous) {
      changes.push({ kind: FORM_CHANGE_KIND.SECTION_ADDED, key: section.key, subject: section.title, from: null, to: `Sección «${section.title}»` });
    } else if (previous.title !== section.title || (previous.description ?? "") !== (section.description ?? "")) {
      changes.push({
        kind: FORM_CHANGE_KIND.SECTION_CHANGED,
        key: section.key,
        subject: section.title,
        from: `Sección «${previous.title}»${previous.description ? `: ${previous.description}` : ""}`,
        to: `Sección «${section.title}»${section.description ? `: ${section.description}` : ""}`,
      });
    }
  }
  for (const section of before?.sections ?? []) {
    if (!nextSections.has(section.key)) {
      changes.push({ kind: FORM_CHANGE_KIND.SECTION_RETIRED, key: section.key, subject: section.title, from: `Sección «${section.title}»`, to: null });
    }
  }

  const previousFields = before ? located(before) : new Map();
  const nextFields = located(after);
  for (const [key, { field, section }] of nextFields) {
    const previous = previousFields.get(key);
    if (!previous) {
      changes.push({ kind: FORM_CHANGE_KIND.ADDED, key, subject: field.label, from: null, to: describeField(field, section) });
      continue;
    }
    const aspects = changedAspects(previous.field, field, previous.section, section);
    if (aspects.length > 0) {
      changes.push({
        kind: FORM_CHANGE_KIND.CHANGED,
        key,
        subject: field.label,
        from: describeField(previous.field, previous.section),
        to: describeField(field, section),
        details: aspects,
      });
    }
  }
  for (const [key, { field, section }] of previousFields) {
    if (!nextFields.has(key)) {
      changes.push({ kind: FORM_CHANGE_KIND.RETIRED, key, subject: field.label, from: describeField(field, section), to: null });
    }
  }

  // Order of the remaining fields (only reported when nothing else explains it).
  const kept = [...nextFields.keys()].filter((key) => previousFields.has(key));
  const keptBefore = [...previousFields.keys()].filter((key) => nextFields.has(key));
  if (kept.join("|") !== keptBefore.join("|")) {
    const labels = (keys: string[], map: Map<string, { field: FieldDefinition }>) => keys.map((key) => map.get(key)!.field.label).join(" → ");
    changes.push({
      kind: FORM_CHANGE_KIND.REORDERED,
      key: "_order",
      subject: "Orden de las preguntas",
      from: labels(keptBefore, previousFields),
      to: labels(kept, nextFields),
    });
  }
  return changes;
}

/** «3 preguntas nuevas, 1 retirada, 2 modificadas». */
export function summarizeChanges(changes: FormChange[]): string {
  const count = (kind: FormChangeKind) => changes.filter((change) => change.kind === kind).length;
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (count(FORM_CHANGE_KIND.ADDED)) parts.push(plural(count(FORM_CHANGE_KIND.ADDED), "pregunta nueva", "preguntas nuevas"));
  if (count(FORM_CHANGE_KIND.RETIRED)) parts.push(plural(count(FORM_CHANGE_KIND.RETIRED), "retirada", "retiradas"));
  if (count(FORM_CHANGE_KIND.CHANGED)) parts.push(plural(count(FORM_CHANGE_KIND.CHANGED), "modificada", "modificadas"));
  const sections = count(FORM_CHANGE_KIND.SECTION_ADDED) + count(FORM_CHANGE_KIND.SECTION_RETIRED) + count(FORM_CHANGE_KIND.SECTION_CHANGED);
  if (sections) parts.push(plural(sections, "cambio de sección", "cambios de sección"));
  if (count(FORM_CHANGE_KIND.REORDERED)) parts.push("nuevo orden");
  return parts.length > 0 ? parts.join(", ") : "Sin cambios";
}

/** The `changes` of the PUBLISH audit row: readable subjects as keys, readable before / after. */
export function changesForAudit(changes: FormChange[]): Record<string, { from: string | null; to: string | null }> {
  const entries: Record<string, { from: string | null; to: string | null }> = {};
  for (const change of changes) {
    const isSection = change.kind.startsWith("section");
    const subject = change.kind === FORM_CHANGE_KIND.REORDERED ? change.subject : `${isSection ? "Sección" : "Pregunta"} «${change.subject}»`;
    let name = subject;
    for (let n = 2; Object.hasOwn(entries, name); n += 1) name = `${subject} (${n})`;
    entries[name] = { from: change.from, to: change.to };
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

/** A stable key from a label: «Coloración de mucosas» → "coloracion_de_mucosas". */
export function slugifyKey(label: string, fallback = "campo"): string {
  const slug = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, FORM_LIMITS.keyLength - 4);
  const withLetter = /^[a-z]/.test(slug) ? slug : `${fallback}_${slug}`.replace(/_+$/g, "");
  return FIELD_KEY_PATTERN.test(withLetter) ? withLetter : fallback;
}

/** `base`, or `base_2`, `base_3`… — the first one not in `taken`. */
export function uniqueKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base.slice(0, FORM_LIMITS.keyLength - 4)}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Keys already used by a definition's fields and sections. */
export function usedKeys(definition: FormDefinitionV1): Set<string> {
  return new Set([...allFields(definition).map((field) => field.key), ...definition.sections.map((section) => section.key)]);
}
