"use client";

import { CONSULTATION_LIMITS, type PhysicalExamStatus } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { NOTES_LABEL_BY_STATUS, PHYSICAL_EXAM_SYSTEMS, statusAdmitsNotes, type PhysicalExamSystemKey } from "../../ui/clinical-catalog";
import type { ExamEntryValue } from "../../ui/form-model";
import { FieldError } from "../form/FieldError";
import { PhysicalExamStatusField } from "../form/PhysicalExamStatusField";
import { TextAreaField } from "../form/TextAreaField";
import styles from "./consultation-form.module.scss";
import { Card } from "@/components/ui";

export type PhysicalExamSectionProps = {
  idPrefix: string;
  values: Record<PhysicalExamSystemKey, ExamEntryValue>;
  /**
   * The physical exam as persisted (form.baseline.storedExam): what was loaded
   * from the server or sent in the last confirmed save. The only source for
   * calling an observation "guardada". Not baseline.values, which also keeps
   * text retained locally and left out of the payload.
   */
  storedExam: Record<string, unknown> | null;
  errors: ConsultationFieldErrors;
  onStatusChange: (system: PhysicalExamSystemKey, status: PhysicalExamStatus | null) => void;
  onNotesChange: (system: PhysicalExamSystemKey, notes: string) => void;
};

export const RETAINED_NOTES_NOTICE =
  "Tus observaciones se conservan en el formulario, pero no se guardarán con este estado. Vuelve a «Anormal» o «No evaluado» para conservarlas.";
export const SAVED_NOTES_HINT = "Observación guardada anteriormente con este estado. Se conserva mientras no cambies el estado.";

/**
 * The persisted observation of `key` under `status`, or null. Same entry shape
 * the form model reads ({ status, notes? }); no extra normalization.
 */
function persistedNotes(storedExam: Record<string, unknown> | null, key: string, status: PhysicalExamStatus | null): string | null {
  const stored = storedExam?.[key];
  if (status === null || stored === null || typeof stored !== "object" || Array.isArray(stored)) return null;
  const entry = stored as { status?: unknown; notes?: unknown };
  if (entry.status !== status || typeof entry.notes !== "string" || entry.notes.trim() === "") return null;
  return entry.notes;
}

/**
 * The 11 body systems, each a three-state selector plus "sin registrar".
 * Observations are editable for "Anormal" and "No evaluado". Switching to a
 * state without observations keeps the text in the form (and says so) but
 * doesn't send it. An observation is shown as saved only when the persisted
 * exam has it under the current state with the same text (e.g. a legacy
 * observation stored under Normal); it stays visible and is resent untouched.
 */
export function PhysicalExamSection({ idPrefix, values, storedExam, errors, onStatusChange, onNotesChange }: PhysicalExamSectionProps) {
  const titleId = `${idPrefix}-exam-title`;
  const errorId = `${idPrefix}-exam-error`;
  return (
    <Card as="section" aria-labelledby={titleId}>
      <div className={styles.sectionHeader}>
        <h2 id={titleId} className={styles.sectionTitle}>
          Examen físico por sistemas
        </h2>
        <p className={styles.sectionDescription}>Ningún sistema viene marcado. Deja «sin registrar» lo que no examinaste.</p>
        <FieldError id={errorId} messages={errors.physicalExam} />
      </div>
      <div className={styles.systems}>
        {PHYSICAL_EXAM_SYSTEMS.map(({ key, label }) => {
          const entry = values[key];
          const hasNotes = entry.notes.trim() !== "";
          const editable = statusAdmitsNotes(entry.status);
          // Saved = persisted under this same state with this same text. Anything else with text is only local.
          const persisted = editable ? null : persistedNotes(storedExam, key, entry.status);
          const savedUnderThisState = persisted !== null && entry.notes === persisted;
          const retained = !editable && !savedUnderThisState && hasNotes;
          const systemId = `${idPrefix}-exam-${key}`;

          return (
            <div key={key} className={styles.system}>
              <PhysicalExamStatusField
                id={systemId}
                legend={label}
                value={entry.status}
                onChange={(status) => onStatusChange(key, status)}
                showDetails={editable || savedUnderThisState || retained}
              >
                {editable ? (
                  <TextAreaField
                    id={`${systemId}-notes`}
                    label={`${(entry.status && NOTES_LABEL_BY_STATUS[entry.status]) ?? "Observaciones"} — ${label}`}
                    value={entry.notes}
                    rows={2}
                    maxLength={CONSULTATION_LIMITS.longText}
                    onChange={(notes) => onNotesChange(key, notes)}
                  />
                ) : savedUnderThisState ? (
                  // Read-only: editing it would change the entry and stop it being resent as stored.
                  <div className={styles.notice}>
                    <p>
                      <strong>Observación guardada:</strong> {persisted}
                    </p>
                    <p>{SAVED_NOTES_HINT}</p>
                  </div>
                ) : (
                  <p className={styles.notice}>{RETAINED_NOTES_NOTICE}</p>
                )}
              </PhysicalExamStatusField>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
