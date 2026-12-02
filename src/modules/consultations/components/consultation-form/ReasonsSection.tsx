"use client";

import { Card, Choice, ChoiceGroup } from "@/components/ui";
import type { VisitReason } from "@/generated/prisma/enums";
import { VISIT_REASON_LABEL } from "@/i18n/es/enums";
import type { ConsultationFieldErrors } from "../../errors";
import { REASON_OPTIONS } from "../../reason-rules";

export type ReasonsSectionProps = {
  idPrefix: string;
  value: VisitReason[];
  errors: ConsultationFieldErrors;
  onChange: (reasons: VisitReason[]) => void;
};

export const REASONS_HINT = "Deciden qué se pide para cerrar. Sin motivo se trata como «Consulta».";

/** The visit's motivos as chips: prefilled from the arrival, editable here. */
export function ReasonsSection({ idPrefix, value, errors, onChange }: ReasonsSectionProps) {
  function toggle(reason: VisitReason, checked: boolean) {
    onChange(checked ? [...value, reason] : value.filter((current) => current !== reason));
  }
  return (
    <Card as="section" aria-label="Motivo de la visita">
      <ChoiceGroup legend="Motivo de la visita" hint={REASONS_HINT} error={errors.reasons}>
        {REASON_OPTIONS.map((reason) => (
          <Choice
            key={reason}
            type="checkbox"
            appearance="chip"
            name={`${idPrefix}-reasons`}
            value={reason}
            checked={value.includes(reason)}
            onChange={(event) => toggle(reason, event.target.checked)}
            label={VISIT_REASON_LABEL[reason]}
          />
        ))}
      </ChoiceGroup>
    </Card>
  );
}
