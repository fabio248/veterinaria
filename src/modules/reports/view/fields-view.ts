import type { FieldDefinition, FormDefinitionV1 } from "@/modules/forms/definition/schema";
import { formatFieldValue, hasAnswer, retiredKeys, type FieldValues } from "@/modules/forms/definition/values";
import type { FieldItem } from "../pdf/components";

/** Configurable fields ready to print: what `DynamicFieldsView` shows, as text. */
export type FieldsView = {
  sections: { title: string; items: FieldItem[] }[];
  /** Stored keys the definition doesn't have, with their last known label. */
  retired: FieldItem[];
};

export type FieldsSource = {
  definition: FormDefinitionV1 | null;
  values: FieldValues;
  retired: ReadonlyMap<string, FieldDefinition>;
};

/**
 * Sections and values with the labels of the form version the record was captured with, plus the
 * retired fields, exactly as the screen's DynamicFieldsView reads them. `answeredOnly` drops
 * unanswered questions (the consultation detail does; the patient's card doesn't). Pure.
 */
export function toFieldsView({ definition, values, retired }: FieldsSource, { answeredOnly }: { answeredOnly: boolean }): FieldsView {
  const retiredList = definition ? retiredKeys(definition, values) : Object.keys(values);
  return {
    sections: (definition?.sections ?? [])
      .map((section) => ({
        title: section.title,
        items: section.fields
          .filter((field) => !answeredOnly || hasAnswer(values[field.key]))
          .map((field) => ({ label: field.label, value: hasAnswer(values[field.key]) ? formatFieldValue(field, values[field.key]) : null })),
      }))
      .filter((section) => section.items.length > 0),
    retired: retiredList.map((key) => {
      const field = retired.get(key);
      return { label: field?.label ?? key, value: formatFieldValue(field, values[key]) };
    }),
  };
}

export function isEmptyFieldsView(view: FieldsView): boolean {
  return view.sections.length === 0 && view.retired.length === 0;
}
