"use client";

import { useId } from "react";
import { Field, Input } from "@/components/ui";

export type FieldBaseProps = {
  /** Control id (also its name). Generated when omitted. */
  id?: string;
  label: string;
  /** Short note next to the label, e.g. "Obligatorio para cerrar". Text, not just an asterisk. */
  requirement?: string;
  hint?: string;
  errors?: readonly string[];
  disabled?: boolean;
};

export type TextFieldProps = FieldBaseProps & {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  autoComplete?: string;
};

/**
 * Controlled single-line text field on the shared Field + Input (label, requirement note,
 * hint and inline errors wired with htmlFor / aria-describedby / aria-invalid). No native
 * `required`: drafts may be incomplete, and the server decides what a save or a close needs.
 */
export function TextField({ id, label, requirement, hint, errors, disabled, value, onChange, maxLength, autoComplete = "off" }: TextFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  return (
    <Field id={controlId} label={label} requirement={requirement} hint={hint} error={errors}>
      <Input
        name={controlId}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        autoComplete={autoComplete}
        disabled={disabled}
      />
    </Field>
  );
}
