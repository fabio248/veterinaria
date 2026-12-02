"use client";

import { useId, useRef, type ReactNode } from "react";
import { PHYSICAL_EXAM_STATUS, type PhysicalExamStatus } from "../../constants";
import { PHYSICAL_EXAM_STATUS_LABELS } from "../../ui/clinical-catalog";
import { Button, Choice } from "@/components/ui";
import { describedBy, fieldIds, hasErrors } from "./field-ids";
import { FieldError } from "./FieldError";
import styles from "./form.module.scss";

const OPTIONS = [PHYSICAL_EXAM_STATUS.NORMAL, PHYSICAL_EXAM_STATUS.ABNORMAL, PHYSICAL_EXAM_STATUS.NOT_EVALUATED] as const;

export type PhysicalExamStatusFieldProps = {
  /** Base id; also the radio group name. Generated when omitted. */
  id?: string;
  /** Body system, e.g. "Cardiovascular". */
  legend: string;
  /** null = not recorded. Nothing is preselected (a default "Normal" invites false records). */
  value: PhysicalExamStatus | null;
  onChange: (value: PhysicalExamStatus | null) => void;
  errors?: readonly string[];
  disabled?: boolean;
  /** Details under the options, e.g. the notes field for that system. */
  children?: ReactNode;
  /** Whether to show `children`. Defaults to "only while Anormal is selected". */
  showDetails?: boolean;
};

/**
 * Three-state selector for one body system: a fieldset of native radios
 * (arrow keys move within the group, Tab leaves it), each with a visible
 * text label. "Quitar selección" returns to "not recorded", which radios
 * alone can't do. From desktop width the system name and its options share
 * one line (compact rows); details and errors go below.
 */
export function PhysicalExamStatusField({
  id,
  legend,
  value,
  onChange,
  errors,
  disabled,
  children,
  showDetails = value === PHYSICAL_EXAM_STATUS.ABNORMAL,
}: PhysicalExamStatusFieldProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const ids = fieldIds(baseId);
  const legendId = `${baseId}-legend`;
  const invalid = hasErrors(errors);
  const optionsRef = useRef<HTMLDivElement>(null);

  /** Clears the selection; the button disappears, so focus returns to the group instead of the page. */
  function clear() {
    onChange(null);
    optionsRef.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus();
  }

  return (
    <fieldset className={styles.exam} disabled={disabled} aria-describedby={describedBy(invalid && ids.error)}>
      <legend id={legendId} className={styles.legend}>
        {legend}
      </legend>
      <div ref={optionsRef} className={styles.options}>
        {OPTIONS.map((option) => (
          <Choice
            key={option}
            type="radio"
            name={baseId}
            value={option}
            label={PHYSICAL_EXAM_STATUS_LABELS[option]}
            size="sm"
            checked={value === option}
            onChange={() => onChange(option)}
          />
        ))}
      </div>
      {value !== null && !disabled && (
        <Button variant="text" size="sm" className={styles.clear} onClick={clear} aria-describedby={legendId}>
          Quitar selección
        </Button>
      )}
      {showDetails && children}
      <FieldError id={ids.error} messages={errors} />
    </fieldset>
  );
}
