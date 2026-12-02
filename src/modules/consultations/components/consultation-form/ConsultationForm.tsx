"use client";

import type { ReactNode } from "react";
import { DynamicFields } from "@/modules/forms/components/DynamicFields";
import { FormStatus } from "../form/FormStatus";
import styles from "./consultation-form.module.scss";
import { PhysicalExamSection } from "./PhysicalExamSection";
import { SoapSection } from "./SoapSection";
import type { ConsultationFormState } from "./useConsultationForm";
import { VitalSignsSection } from "./VitalSignsSection";
import { Alert, InlineMessage } from "@/components/ui";

export type ConsultationFormProps = {
  form: ConsultationFormState;
  /** Prefix of every control id; must be unique on the page. */
  idPrefix?: string;
  /** True while an action runs: controls are disabled to prevent duplicate submissions. */
  busy?: boolean;
  /**
   * Disables every control without marking the form busy, for a lasting state
   * where nothing more can be saved (e.g. the draft was closed elsewhere). The
   * local values stay visible. Not aria-busy: some screen readers stop reading
   * the content of an element marked busy.
   */
  disabled?: boolean;
  /** Called on submit (Enter in a single-line field, or a submit button in `actions`). */
  onSubmit?: () => void;
  /** Buttons (Guardar, Revisar y cerrar…), provided by the screen. */
  actions?: ReactNode;
  /** Extra content inside the status message, e.g. "Cargar versión actual" on a conflict. */
  statusActions?: ReactNode;
  /** Text under the form status message (not buttons: those go in statusActions). */
  statusDetails?: ReactNode;
  /** Read-only content after the fields, e.g. values of retired configurable fields. */
  afterFields?: ReactNode;
};

/**
 * The reusable consultation form: SOAP, vital signs and physical exam, plus
 * one form-level status region and a pending-changes indicator. It renders
 * the state of useConsultationForm and calls no server code.
 *
 * Read-only (closed consultation), busy and disabled states disable every
 * control through one native `<fieldset disabled>`.
 *
 * Layout only depends on the form's own width (container query): one column
 * on phones and tablets, SOAP | vital signs + exam on a wide desktop, with
 * compact one-line vital and exam rows from desktop width.
 */
export function ConsultationForm({
  form,
  idPrefix = "consulta",
  busy = false,
  disabled: disabledByScreen = false,
  onSubmit,
  actions,
  statusActions,
  statusDetails,
  afterFields,
}: ConsultationFormProps) {
  const disabled = form.readOnly || busy || disabledByScreen;
  return (
    <form
      className={styles.form}
      // UNSAVED_CHANGES_SCOPE_ATTRIBUTE: this form's own submits (save, close) never trigger the leave question.
      data-unsaved-changes-scope=""
      noValidate
      aria-busy={busy || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit?.();
      }}
    >
      {form.readOnly && (
        <Alert tone="info" icon="lock">
          Consulta cerrada: solo lectura. No se puede modificar ni reabrir.
        </Alert>
      )}
      {/* Unnamed on purpose: it only disables every control at once; each section is its own labelled region. */}
      <fieldset className={styles.fields} disabled={disabled}>
        <SoapSection idPrefix={idPrefix} values={form.values.text} errors={form.fieldErrors} onChange={form.setText} />
        {/* Second column on a wide desktop (SOAP on the left); stacked under SOAP otherwise. */}
        <div className={styles.side}>
          <VitalSignsSection idPrefix={idPrefix} values={form.values.vitals} errors={form.fieldErrors} onChange={form.setVital} />
          <PhysicalExamSection
            idPrefix={idPrefix}
            values={form.values.exam}
            storedExam={form.baseline.storedExam}
            errors={form.fieldErrors}
            onStatusChange={form.setExamStatus}
            onNotesChange={form.setExamNotes}
          />
        </div>
        {/* Configurable sections (dynamic expediente): full width under both columns. */}
        {(form.renderedForm || afterFields) && (
          <div className={styles.extra}>
            {form.renderedForm && (
              <DynamicFields
                definition={form.renderedForm.definition}
                values={form.values.custom ?? {}}
                onChange={form.setCustom}
                errors={form.fieldErrors}
                idPrefix={`${idPrefix}-campo`}
                requiredLabel="Obligatorio para cerrar"
                disabled={disabled}
              />
            )}
            {afterFields}
          </div>
        )}
      </fieldset>
      <div className={styles.footer}>
        {/* The only live region of the form: one announcement per save. */}
        <FormStatus status={form.status} details={statusDetails}>
          {statusActions}
        </FormStatus>
        {form.dirty && !form.readOnly && (
          // Static text, not announced on every keystroke.
          <InlineMessage tone="neutral" icon="edit">
            Tienes cambios sin guardar.
          </InlineMessage>
        )}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </form>
  );
}
