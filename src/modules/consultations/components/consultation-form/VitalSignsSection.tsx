"use client";

import type { ConsultationVitalField } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { VITAL_SIGN_FIELDS } from "../../ui/clinical-catalog";
import { VitalSignField } from "../form/VitalSignField";
import styles from "./consultation-form.module.scss";
import { Card } from "@/components/ui";

export type VitalSignsSectionProps = {
  idPrefix: string;
  values: Record<ConsultationVitalField, string>;
  errors: ConsultationFieldErrors;
  onChange: (field: ConsultationVitalField, value: string) => void;
};

/**
 * The five vital signs of the schema, all optional. Text is kept as typed
 * (comma or dot); the server converts and reports what it can't read,
 * without clearing the field. No clinical ranges here.
 */
export function VitalSignsSection({ idPrefix, values, errors, onChange }: VitalSignsSectionProps) {
  const titleId = `${idPrefix}-vitals-title`;
  const descriptionId = `${idPrefix}-vitals-description`;
  return (
    <Card as="section" aria-labelledby={titleId} aria-describedby={descriptionId}>
      <div className={styles.sectionHeader}>
        <h2 id={titleId} className={styles.sectionTitle}>
          Signos vitales
        </h2>
        <p id={descriptionId} className={styles.sectionDescription}>
          Opcionales. Puedes usar coma o punto decimal (38,5 o 38.5).
        </p>
      </div>
      <div className={styles.vitals}>
        {VITAL_SIGN_FIELDS.map(({ key, label, unit, unitName, integer }) => (
          <VitalSignField
            key={key}
            id={`${idPrefix}-${key}`}
            label={label}
            unit={unit}
            unitName={unitName}
            integer={integer}
            value={values[key]}
            errors={errors[key]}
            onChange={(value) => onChange(key, value)}
          />
        ))}
      </div>
    </Card>
  );
}
