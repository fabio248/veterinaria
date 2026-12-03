/**
 * Constants of the dynamic expediente (configurable forms). Spec:
 * agent-os/specs/2026-11-30-expediente-form-builder/spec.md.
 *
 * Pure module: safe for client components.
 */
import type { PermissionKey } from "@/lib/auth/types";

/** Designing forms (add, retire, reorder fields; publish). Admin-only by default. */
export const FORMS_PERMISSION = "forms:manage" as const satisfies PermissionKey;

/** Field types of FormSchemaV1. Stored in definitions and in form_field_keys: never rename a value. */
export const FIELD_TYPE = {
  SHORT_TEXT: "short_text",
  LONG_TEXT: "long_text",
  NUMBER: "number",
  DATE: "date",
  BOOLEAN: "boolean",
  SELECT: "select",
  MULTISELECT: "multiselect",
} as const;
export type FieldType = (typeof FIELD_TYPE)[keyof typeof FIELD_TYPE];
export const FIELD_TYPES = Object.values(FIELD_TYPE) as readonly FieldType[];

/** Names the clinic knows from Google Forms (plus Número). */
export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  [FIELD_TYPE.SHORT_TEXT]: "Respuesta corta",
  [FIELD_TYPE.LONG_TEXT]: "Párrafo",
  [FIELD_TYPE.NUMBER]: "Número",
  [FIELD_TYPE.DATE]: "Fecha",
  [FIELD_TYPE.BOOLEAN]: "Sí / No",
  [FIELD_TYPE.SELECT]: "Opción única",
  [FIELD_TYPE.MULTISELECT]: "Casillas (varias)",
};

/** Decorative glyph per type, always shown next to the type name (never alone). */
export const FIELD_TYPE_ICON: Record<FieldType, string> = {
  [FIELD_TYPE.SHORT_TEXT]: "—",
  [FIELD_TYPE.LONG_TEXT]: "≡",
  [FIELD_TYPE.NUMBER]: "#",
  [FIELD_TYPE.DATE]: "📅",
  [FIELD_TYPE.BOOLEAN]: "◐",
  [FIELD_TYPE.SELECT]: "◉",
  [FIELD_TYPE.MULTISELECT]: "☑",
};

export const CHOICE_TYPES: ReadonlySet<FieldType> = new Set([FIELD_TYPE.SELECT, FIELD_TYPE.MULTISELECT]);

/** Version of the definition format (FormSchemaV1). */
export const FORM_SCHEMA_VERSION = 1;

/**
 * Technical caps. They protect the server and keep the form usable; they are
 * not clinical rules.
 */
export const FORM_LIMITS = {
  sections: 30,
  fieldsPerForm: 150,
  optionsPerField: 60,
  keyLength: 64,
  labelLength: 200,
  helpLength: 500,
  optionLabelLength: 120,
  shortText: 2_000,
  longText: 50_000,
  /** Largest absolute value a number field accepts. */
  numberAbs: 1_000_000_000,
  quickPicks: 8,
} as const;

/** Above this many required fields the builder nudges: mandatory fields get junk answers. */
export const REQUIRED_FIELDS_NUDGE = 10;

/** Field keys: lowercase ASCII, digits and underscore, starting with a letter. */
export const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
/** Option keys may start with a digit ("5_6"). */
export const OPTION_KEY_PATTERN = /^[a-z0-9][a-z0-9_]*$/;
/** ISO calendar date, no time zone (clinic dates). */
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Autosave delay of the builder draft, in ms. */
export const BUILDER_AUTOSAVE_MS = 800;
