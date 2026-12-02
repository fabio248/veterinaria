"use client";

import type { ConsultationTextField } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { SOAP_FIELDS } from "../../ui/clinical-catalog";
import { TextAreaField } from "../form/TextAreaField";
import { TextField } from "../form/TextField";
import type { RuleField } from "../../reason-rules";
import { SectionFrame } from "./SectionFrame";

export type SoapSectionProps = {
  idPrefix: string;
  values: Record<ConsultationTextField, string>;
  errors: ConsultationFieldErrors;
  onChange: (field: ConsultationTextField, value: string) => void;
  /** Fields required to close with the consultation's motivos. */
  required: ReadonlySet<RuleField>;
  collapsed?: boolean;
  hasData?: boolean;
};
export const REQUIRED_TO_CLOSE_NOTE = "Obligatorio para cerrar";

/**
 * Chief complaint and SOAP notes. Fields required to close are labelled as
 * such, but nothing is required to save a draft. Size limits are the schema's.
 */
export function SoapSection({ idPrefix, values, errors, onChange, required, collapsed = false, hasData = false }: SoapSectionProps) {
  const titleId = `${idPrefix}-soap-title`;
  return (
    <SectionFrame
      titleId={titleId}
      title="Motivo y notas SOAP"
      collapsed={collapsed}
      hasData={hasData}
      description={<>Puedes guardar el borrador incompleto. Para cerrar la consulta se necesitan los campos marcados como «{REQUIRED_TO_CLOSE_NOTE}».</>}
    >
      {SOAP_FIELDS.map(({ key, label, hint, multiline, maxLength }) => {
        const common = {
          id: `${idPrefix}-${key}`,
          label,
          hint,
          maxLength,
          value: values[key],
          errors: errors[key],
          requirement: required.has(key as RuleField) ? REQUIRED_TO_CLOSE_NOTE : undefined,
          onChange: (value: string) => onChange(key, value),
        };
        return multiline ? <TextAreaField key={key} {...common} rows={key === "subjective" || key === "plan" ? 5 : 4} showCount /> : <TextField key={key} {...common} />;
      })}
    </SectionFrame>
  );
}
