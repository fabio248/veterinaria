"use client";

import { useId } from "react";
import { Field, Textarea } from "@/components/ui";
import type { FieldBaseProps } from "./TextField";

export type TextAreaFieldProps = FieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  maxLength?: number;
  /** Shows "N de MAX caracteres" under the field (needs maxLength). */
  showCount?: boolean;
};

/** Controlled multi-line text field (SOAP sections), same wiring as TextField. */
export function TextAreaField({ id, label, requirement, hint, errors, disabled, value, onChange, rows = 4, maxLength, showCount = false }: TextAreaFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  return (
    <Field id={controlId} label={label} requirement={requirement} hint={hint} error={errors}>
      <Textarea
        name={controlId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        maxLength={maxLength}
        showCount={showCount}
        disabled={disabled}
      />
    </Field>
  );
}
