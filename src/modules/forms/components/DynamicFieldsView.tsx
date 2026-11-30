import type { FieldDefinition, FormDefinitionV1 } from "../definition/schema";
import { formatFieldValue, hasAnswer, retiredKeys, type FieldValues } from "../definition/values";
import styles from "./fields.module.scss";

export type DynamicFieldsViewProps = {
  /** The definition the values were captured with (labels and options of that time). */
  definition: FormDefinitionV1 | null;
  values: FieldValues;
  /**
   * Labels for stored keys `definition` doesn't have (fields retired before the
   * record moved to this version). Without one, the key itself is shown.
   */
  retiredDefinitions?: ReadonlyMap<string, FieldDefinition>;
  /** Hide fields without an answer (detail views). */
  answeredOnly?: boolean;
  headingLevel?: 2 | 3;
};

/**
 * Read-only configurable fields: one list per section, with the labels the
 * record was captured with, plus values of retired fields. Server-safe.
 */
export function DynamicFieldsView({ definition, values, retiredDefinitions, answeredOnly = false, headingLevel = 2 }: DynamicFieldsViewProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const retired = definition ? retiredKeys(definition, values) : Object.keys(values);
  const sections = (definition?.sections ?? [])
    .map((section) => ({ ...section, fields: answeredOnly ? section.fields.filter((field) => hasAnswer(values[field.key])) : section.fields }))
    .filter((section) => section.fields.length > 0);

  if (sections.length === 0 && retired.length === 0) {
    return answeredOnly ? null : <p className={styles.empty}>Sin datos registrados.</p>;
  }

  return (
    <div className={styles.sections}>
      {sections.map((section) => (
        <section key={section.key} className={styles.section} aria-labelledby={`vista-${section.key}`}>
          <div className={`${styles.sectionBody} ${styles.viewBody}`}>
            <Heading id={`vista-${section.key}`} className={styles.sectionTitle}>
              {section.title}
            </Heading>
            <dl className={styles.list}>
              {section.fields.map((field) => (
                <div key={field.key} className={styles.row}>
                  <dt>{field.label}</dt>
                  <dd>{formatFieldValue(field, values[field.key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ))}
      {retired.length > 0 && (
        <section className={styles.retired} aria-labelledby="vista-retirados">
          <Heading id="vista-retirados" className={styles.retiredTitle}>
            Campos retirados del formulario
          </Heading>
          <p className={styles.help}>Se registraron con una versión anterior del formulario. Se conservan como estaban.</p>
          <dl className={styles.list}>
            {retired.map((key) => {
              const field = retiredDefinitions?.get(key);
              return (
                <div key={key} className={styles.row}>
                  <dt>{field?.label ?? key}</dt>
                  <dd>{formatFieldValue(field, values[key])}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}
    </div>
  );
}
