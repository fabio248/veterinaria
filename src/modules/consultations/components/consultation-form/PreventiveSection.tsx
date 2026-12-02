"use client";

import { CONSULTATION_LIMITS } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { PREVENTIVE_FIELDS } from "../../ui/clinical-catalog";
import { TextAreaField } from "../form/TextAreaField";
import { SectionFrame } from "./SectionFrame";
import { REQUIRED_TO_CLOSE_NOTE } from "./SoapSection";

export type PreventiveSectionProps = {
  idPrefix: string;
  field: keyof typeof PREVENTIVE_FIELDS;
  value: string;
  required: boolean;
  collapsed: boolean;
  hasData: boolean;
  errors: ConsultationFieldErrors;
  onChange: (value: string) => void;
};

/** «Vacunas aplicadas» or «Antiparasitario aplicado»: free text, as the vets already write it. */
export function PreventiveSection({ idPrefix, field, value, required, collapsed, hasData, errors, onChange }: PreventiveSectionProps) {
  const { title, label, hint } = PREVENTIVE_FIELDS[field];
  return (
    <SectionFrame titleId={`${idPrefix}-${field}-title`} title={title} collapsed={collapsed} hasData={hasData}>
      <TextAreaField
        id={`${idPrefix}-${field}`}
        label={label}
        hint={hint}
        rows={3}
        maxLength={CONSULTATION_LIMITS.shortText}
        value={value}
        errors={errors[field]}
        requirement={required ? REQUIRED_TO_CLOSE_NOTE : undefined}
        onChange={onChange}
      />
    </SectionFrame>
  );
}
