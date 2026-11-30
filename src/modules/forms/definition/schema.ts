/**
 * FormSchemaV1: the shape of a form definition (one version of «Consulta» or
 * «Datos del paciente»), validated with Zod 4 before every write.
 *
 * Core fields (SOAP, vital signs, patient identity…) are not part of a
 * definition: they are typed columns. A definition only holds the
 * configurable sections and fields. Pure module, shared with the browser.
 */
import { z } from "zod";
import {
  CHOICE_TYPES,
  FIELD_KEY_PATTERN,
  FIELD_TYPE,
  FIELD_TYPES,
  FORM_LIMITS,
  FORM_SCHEMA_VERSION,
  OPTION_KEY_PATTERN,
  type FieldType,
} from "../constants";

const key = (label: string, pattern: RegExp) =>
  z
    .string({ error: `${label}: identificador inválido.` })
    .max(FORM_LIMITS.keyLength, `${label}: identificador demasiado largo.`)
    .regex(pattern, `${label}: identificador inválido.`);

const label = (subject: string, max: number) =>
  z
    .string({ error: `${subject} debe ser texto.` })
    .trim()
    .min(1, `${subject} no puede quedar vacío.`)
    .max(max, `${subject} admite como máximo ${max} caracteres.`);

const optionalText = (subject: string, max: number) =>
  z
    .string({ error: `${subject} debe ser texto.` })
    .trim()
    .max(max, `${subject} admite como máximo ${max} caracteres.`)
    .transform((value) => (value ? value : undefined))
    .optional();

export const fieldOptionSchema = z.strictObject({
  key: key("Opción", OPTION_KEY_PATTERN),
  label: label("El texto de la opción", FORM_LIMITS.optionLabelLength),
  /** «No se realizó»: picking it clears the other options, and picking another clears it. */
  exclusive: z.boolean().optional(),
});
export type FieldOption = z.infer<typeof fieldOptionSchema>;

const finiteNumber = z
  .number({ error: "Debe ser un número." })
  .refine(Number.isFinite, "Debe ser un número.")
  .refine((value) => Math.abs(value) <= FORM_LIMITS.numberAbs, "El número es demasiado grande.");

export const fieldDefinitionSchema = z
  .strictObject({
    key: key("Campo", FIELD_KEY_PATTERN),
    type: z.enum(FIELD_TYPES as [FieldType, ...FieldType[]], { error: "Tipo de campo desconocido." }),
    label: label("La pregunta", FORM_LIMITS.labelLength),
    help: optionalText("La ayuda", FORM_LIMITS.helpLength),
    required: z.boolean().default(false),
    // number
    unit: optionalText("La unidad", 20),
    integer: z.boolean().optional(),
    min: finiteNumber.optional(),
    max: finiteNumber.optional(),
    quickPicks: z.array(finiteNumber).max(FORM_LIMITS.quickPicks).optional(),
    // select / multiselect
    options: z.array(fieldOptionSchema).max(FORM_LIMITS.optionsPerField).optional(),
    allowOther: z.boolean().optional(),
    // boolean
    detailWhenYes: z.strictObject({ label: label("La pregunta de detalle", FORM_LIMITS.labelLength) }).optional(),
  })
  .superRefine((field, ctx) => {
    const isChoice = CHOICE_TYPES.has(field.type);
    if (isChoice) {
      const options = field.options ?? [];
      if (options.length < 2 && !(options.length === 1 && field.allowOther)) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Agrega al menos dos opciones." });
      }
      const seen = new Set<string>();
      for (const option of options) {
        if (seen.has(option.key)) ctx.addIssue({ code: "custom", path: ["options"], message: "Hay opciones repetidas." });
        seen.add(option.key);
      }
      if (field.type === FIELD_TYPE.SELECT && options.some((option) => option.exclusive)) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Solo las casillas pueden tener una opción que excluye a las demás." });
      }
    } else if (field.options !== undefined || field.allowOther !== undefined) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Solo las preguntas de opciones tienen opciones." });
    }
    if (field.type !== FIELD_TYPE.NUMBER && (field.unit || field.integer !== undefined || field.min !== undefined || field.max !== undefined || field.quickPicks)) {
      ctx.addIssue({ code: "custom", path: ["unit"], message: "Unidad, límites y accesos rápidos son solo para números." });
    }
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
      ctx.addIssue({ code: "custom", path: ["min"], message: "El mínimo no puede ser mayor que el máximo." });
    }
    if (field.type !== FIELD_TYPE.BOOLEAN && field.detailWhenYes) {
      ctx.addIssue({ code: "custom", path: ["detailWhenYes"], message: "El detalle es solo para preguntas Sí / No." });
    }
  });
export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>;
export type FieldDefinitionInput = z.input<typeof fieldDefinitionSchema>;

export const sectionSchema = z.strictObject({
  key: key("Sección", FIELD_KEY_PATTERN),
  title: label("El título de la sección", FORM_LIMITS.labelLength),
  description: optionalText("La descripción", FORM_LIMITS.helpLength),
  fields: z.array(fieldDefinitionSchema),
});
export type FormSection = z.infer<typeof sectionSchema>;

export const formSchemaV1 = z
  .strictObject({
    schemaVersion: z.literal(FORM_SCHEMA_VERSION),
    sections: z.array(sectionSchema).max(FORM_LIMITS.sections, `Máximo ${FORM_LIMITS.sections} secciones.`),
  })
  .superRefine((form, ctx) => {
    const fieldKeys = new Set<string>();
    const sectionKeys = new Set<string>();
    let total = 0;
    form.sections.forEach((section, sectionIndex) => {
      if (sectionKeys.has(section.key)) {
        ctx.addIssue({ code: "custom", path: ["sections", sectionIndex, "key"], message: "Hay secciones repetidas." });
      }
      sectionKeys.add(section.key);
      section.fields.forEach((field, fieldIndex) => {
        total += 1;
        if (fieldKeys.has(field.key)) {
          ctx.addIssue({
            code: "custom",
            path: ["sections", sectionIndex, "fields", fieldIndex, "key"],
            message: "Hay preguntas repetidas.",
          });
        }
        fieldKeys.add(field.key);
      });
    });
    if (total > FORM_LIMITS.fieldsPerForm) {
      ctx.addIssue({ code: "custom", path: ["sections"], message: `Máximo ${FORM_LIMITS.fieldsPerForm} preguntas por formulario.` });
    }
  });
export type FormDefinitionV1 = z.infer<typeof formSchemaV1>;

/** An empty definition (a form with no configurable fields). */
export function emptyDefinition(): FormDefinitionV1 {
  return { schemaVersion: FORM_SCHEMA_VERSION, sections: [] };
}

/** Every field of a definition, in display order. */
export function allFields(definition: FormDefinitionV1): FieldDefinition[] {
  return definition.sections.flatMap((section) => section.fields);
}

/** field key → definition. */
export function fieldsByKey(definition: FormDefinitionV1): Map<string, FieldDefinition> {
  return new Map(allFields(definition).map((field) => [field.key, field]));
}

/**
 * Parses a stored definition. Published definitions were validated before
 * they were written; a row that doesn't parse is a bug, so this throws.
 */
export function parseStoredDefinition(value: unknown): FormDefinitionV1 {
  return formSchemaV1.parse(value);
}
