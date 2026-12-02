"use client";

import type { ConsultationVitalField } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { VITAL_SIGN_FIELDS } from "../../ui/clinical-catalog";
import { VitalSignField } from "../form/VitalSignField";
import { SingleChoiceField } from "../form/SingleChoiceField";
import { DehydrationLevel, MucousMembraneColor } from "@/generated/prisma/enums";
import { DEHYDRATION_LABEL, MUCOUS_MEMBRANE_LABEL } from "@/i18n/es/enums";
import styles from "./consultation-form.module.scss";
import type { RuleField } from "../../reason-rules";
import { SectionFrame } from "./SectionFrame";
import { REQUIRED_TO_CLOSE_NOTE } from "./SoapSection";

export type VitalSignsSectionProps = {
  idPrefix: string;
  values: Record<ConsultationVitalField, string>;
  errors: ConsultationFieldErrors;
  onChange: (field: ConsultationVitalField, value: string) => void;
  mucousMembranes: MucousMembraneColor | null;
  dehydration: DehydrationLevel | null;
  onMucousMembranesChange: (value: MucousMembraneColor | null) => void;
  onDehydrationChange: (value: DehydrationLevel | null) => void;
  /** Fields required to close with the consultation's motivos (weight for vaccines, all for prequirúrgica). */
  required: ReadonlySet<RuleField>;
  collapsed?: boolean;
  hasData?: boolean;
};

const MUCOUS_OPTIONS = Object.values(MucousMembraneColor).map((value) => ({ value, label: MUCOUS_MEMBRANE_LABEL[value] }));
const DEHYDRATION_OPTIONS = Object.values(DehydrationLevel).map((value) => ({ value, label: DEHYDRATION_LABEL[value] }));

/**
 * The five vital signs, mucous membrane color and dehydration of the schema, all optional. Text is kept as typed
 * (comma or dot); the server converts and reports what it can't read,
 * without clearing the field. No clinical ranges here.
 */
export function VitalSignsSection({
  idPrefix,
  values,
  errors,
  onChange,
  mucousMembranes,
  dehydration,
  onMucousMembranesChange,
  onDehydrationChange,
  required,
  collapsed = false,
  hasData = false,
}: VitalSignsSectionProps) {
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
      <SingleChoiceField
        id={`${idPrefix}-mucousMembranes`}
        legend="Coloración de mucosas"
        options={MUCOUS_OPTIONS}
        value={mucousMembranes}
        errors={errors.mucousMembranes}
        onChange={onMucousMembranesChange}
      />
      <SingleChoiceField
        id={`${idPrefix}-dehydration`}
        legend="% de deshidratación"
        options={DEHYDRATION_OPTIONS}
        value={dehydration}
        errors={errors.dehydration}
        onChange={onDehydrationChange}
      />
    </SectionFrame>
  );
}
