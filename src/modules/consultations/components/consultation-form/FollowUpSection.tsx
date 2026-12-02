"use client";

import { Field, Input } from "@/components/ui";
import type { ConsultationFieldErrors } from "../../errors";
import { FOLLOW_UP_LABEL } from "../../ui/clinical-catalog";
import { SectionFrame } from "./SectionFrame";

export type FollowUpSectionProps = {
  idPrefix: string;
  value: string;
  collapsed: boolean;
  hasData: boolean;
  errors: ConsultationFieldErrors;
  onChange: (value: string) => void;
};

/** The next check-up or dose date. Optional for every motivo. */
export function FollowUpSection({ idPrefix, value, collapsed, hasData, errors, onChange }: FollowUpSectionProps) {
  const id = `${idPrefix}-followUpDate`;
  return (
    <SectionFrame titleId={`${idPrefix}-followup-title`} title="Seguimiento" collapsed={collapsed} hasData={hasData}>
      <Field id={id} label={FOLLOW_UP_LABEL} optional error={errors.followUpDate}>
        <Input name={id} type="date" value={value} onChange={(event) => onChange(event.target.value)} />
      </Field>
    </SectionFrame>
  );
}
