"use client";

import { useRef } from "react";
import { Button, Choice, ChoiceGroup } from "@/components/ui";
import type { ConsultationFieldErrors } from "../../errors";

export type SingleChoiceFieldProps<T extends string> = {
  id: string;
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
  errors?: ConsultationFieldErrors[string];
};

/**
 * One optional choice as chips (native radios: arrow keys move, Tab leaves). «Quitar selección»
 * returns to "not recorded", which radios alone can't do; focus goes back to the group.
 */
export function SingleChoiceField<T extends string>({ id, legend, options, value, onChange, errors }: SingleChoiceFieldProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  function clear() {
    onChange(null);
    groupRef.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus();
  }
  return (
    <div ref={groupRef}>
      <ChoiceGroup legend={legend} optional error={errors}>
        {options.map((option) => (
          <Choice
            key={option.value}
            type="radio"
            appearance="chip"
            size="sm"
            name={id}
            value={option.value}
            label={option.label}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
        ))}
      </ChoiceGroup>
      {value !== null && (
        <Button variant="text" size="sm" onClick={clear}>
          Quitar selección
        </Button>
      )}
    </div>
  );
}
