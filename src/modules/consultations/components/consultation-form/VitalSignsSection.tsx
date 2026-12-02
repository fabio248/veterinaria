"use client";

import type { ConsultationVitalField } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { VITAL_SIGN_FIELDS } from "../../ui/clinical-catalog";
import { VitalSignField } from "../form/VitalSignField";
import styles from "./consultation-form.module.scss";
import type { RuleField } from "../../reason-rules";
import { SectionFrame } from "./SectionFrame";
import { REQUIRED_TO_CLOSE_NOTE } from "./SoapSection";

export type VitalSignsSectionProps = {
  idPrefix: string;
  values: Record<ConsultationVitalField, string>;
  errors: ConsultationFieldErrors;
  onChange: (field: ConsultationVitalField, value: string) => void;
  /** Fields required to close with the consultation's motivos (weight for vaccines, all for prequirúrgica). */
  required: ReadonlySet<RuleField>;
  collapsed?: boolean;
  hasData?: boolean;
};

/**
 * The five vital signs of the schema, all optional. Text is kept as typed
 * (comma or dot); the server converts and reports what it can't read,
 * without clearing the field. No clinical ranges here.
 */
export function VitalSignsSection({ idPrefix, values, errors, onChange, required, collapsed = false, hasData = false }: VitalSignsSectionProps) {
  const titleId = `${idPrefix}-vitals-title`;
  const anyRequired = VITAL_SIGN_FIELDS.some(({ key }) => required.has(key as RuleField));
  return (
    <SectionFrame
      titleId={titleId}
      title="Signos vitales"
      collapsed={collapsed}
      hasData={hasData}
      description={`${anyRequired ? `Para cerrar se necesitan los marcados como «${REQUIRED_TO_CLOSE_NOTE}».` : "Opcionales."} Puedes usar coma o punto decimal (38,5 o 38.5).`}
    >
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
            requirement={required.has(key as RuleField) ? REQUIRED_TO_CLOSE_NOTE : undefined}
            onChange={(value) => onChange(key, value)}
          />
        ))}
      </div>
    </SectionFrame>
  );
}
