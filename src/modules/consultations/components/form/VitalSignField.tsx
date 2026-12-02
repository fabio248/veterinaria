"use client";

import { useId } from "react";
import { Field, Input } from "@/components/ui";
import type { FieldBaseProps } from "./TextField";

export type VitalSignFieldProps = FieldBaseProps & {
  /** Raw text as typed ("38,5", "38.", ""): parsed on the server, never blocked here. */
  value: string;
  onChange: (value: string) => void;
  /** Visible unit suffix, e.g. "kg", "°C", "lpm". */
  unit: string;
  /** The unit as read aloud, e.g. "kilogramos", "latidos por minuto". */
  unitName: string;
  /** Whole numbers only (heart / respiratory rate): numeric keypad instead of decimal. */
  integer?: boolean;
};

/**
 * Vital sign input for fast entry: a text input (not type="number", which rejects the
 * decimal comma in some locales and changes on scroll) with the mobile numeric keypad, a
 * fixed unit suffix that screen readers announce, and the schema's messages as inline errors.
 * Values are optional and never blocked: out-of-range flags belong to a later stage.
 * From desktop width the label and the input share one line (compact rows).
 */
export function VitalSignField({ id, label, requirement, hint, errors, disabled, value, onChange, unit, unitName, integer = false }: VitalSignFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  return (
    <Field id={controlId} label={label} requirement={requirement} hint={hint} error={errors} layout="row">
      <Input
        name={controlId}
        type="text"
        inputMode={integer ? "numeric" : "decimal"}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        suffix={unit}
        suffixLabel={`en ${unitName}`}
      />
    </Field>
  );
}
