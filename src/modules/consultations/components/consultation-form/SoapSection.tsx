"use client";

import { CLOSING_REQUIRED_FIELDS, type ConsultationTextField } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { SOAP_FIELDS } from "../../ui/clinical-catalog";
import { TextAreaField } from "../form/TextAreaField";
import { TextField } from "../form/TextField";
import styles from "./consultation-form.module.scss";
import { Card } from "@/components/ui";

export type SoapSectionProps = {
  idPrefix: string;
  values: Record<ConsultationTextField, string>;
  errors: ConsultationFieldErrors;
  onChange: (field: ConsultationTextField, value: string) => void;
};

const REQUIRED_TO_CLOSE: ReadonlySet<ConsultationTextField> = new Set(CLOSING_REQUIRED_FIELDS);
export const REQUIRED_TO_CLOSE_NOTE = "Obligatorio para cerrar";

/**
 * Chief complaint and SOAP notes. Fields required to close are labelled as
 * such, but nothing is required to save a draft. Size limits are the schema's.
 */
export function SoapSection({ idPrefix, values, errors, onChange }: SoapSectionProps) {
  const titleId = `${idPrefix}-soap-title`;
  return (
    <Card as="section" aria-labelledby={titleId}>
      <div className={styles.sectionHeader}>
        <h2 id={titleId} className={styles.sectionTitle}>
          Motivo y notas SOAP
        </h2>
        <p className={styles.sectionDescription}>
          Puedes guardar el borrador incompleto. Para cerrar la consulta se necesitan los campos marcados como «{REQUIRED_TO_CLOSE_NOTE}».
        </p>
      </div>
      {SOAP_FIELDS.map(({ key, label, hint, multiline, maxLength }) => {
        const common = {
          id: `${idPrefix}-${key}`,
          label,
          hint,
          maxLength,
          value: values[key],
          errors: errors[key],
          requirement: REQUIRED_TO_CLOSE.has(key) ? REQUIRED_TO_CLOSE_NOTE : undefined,
          onChange: (value: string) => onChange(key, value),
        };
        return multiline ? <TextAreaField key={key} {...common} rows={key === "subjective" || key === "plan" ? 5 : 4} showCount /> : <TextField key={key} {...common} />;
      })}
    </Card>
  );
}
