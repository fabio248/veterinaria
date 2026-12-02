"use client";

import type { ReactNode } from "react";
import { CONSULTATION_VITAL_FIELDS } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import { openSections, requiredFields, type FormSection } from "../../reason-rules";
import { SOAP_FIELDS } from "../../ui/clinical-catalog";
import type { ConsultationFormBaseline } from "../../ui/form-model";
import { DynamicFields } from "@/modules/forms/components/DynamicFields";
import { FormStatus } from "../form/FormStatus";
import { FollowUpSection } from "./FollowUpSection";
import { PreventiveSection } from "./PreventiveSection";
import { ReasonsSection } from "./ReasonsSection";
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

/** Fields of each section, to open a collapsed one that holds a server error. */
const SECTION_FIELDS: Record<FormSection, readonly string[]> = {
  vaccines: ["vaccines"],
  antiparasitic: ["antiparasitic"],
  soap: SOAP_FIELDS.map((field) => field.key),
  followUp: ["followUpDate"],
  vitals: [...CONSULTATION_VITAL_FIELDS, "mucousMembranes", "dehydration"],
  physicalExam: ["physicalExam"],
};

/**
 * Whether a section held data when the form was loaded or last saved. Read from the baseline,
 * not the live values, so a collapsed section never turns into a card while the user types in it.
 */
function storedData(section: FormSection, baseline: ConsultationFormBaseline): boolean {
  const { text, vitals, followUpDate } = baseline.values;
  switch (section) {
    case "vaccines":
    case "antiparasitic":
      return text[section] !== "";
    case "soap":
      return SOAP_FIELDS.some(({ key }) => text[key] !== "");
    case "followUp":
      return followUpDate !== "";
    case "vitals":
      return CONSULTATION_VITAL_FIELDS.some((key) => vitals[key] !== "") || baseline.values.mucousMembranes !== null || baseline.values.dehydration !== null;
    case "physicalExam":
      return baseline.storedExam !== null;
  }
}

function hasErrors(section: FormSection, errors: ConsultationFieldErrors): boolean {
  return SECTION_FIELDS[section].some((field) => (errors[field as keyof ConsultationFieldErrors]?.length ?? 0) > 0);
}

/** Open sections first, collapsed ones after, each group in FORM_SECTIONS order. */
function ordered(sections: readonly FormSection[], isOpen: (section: FormSection) => boolean): FormSection[] {
  return [...sections.filter(isOpen), ...sections.filter((section) => !isOpen(section))];
}

/**
 * The reusable consultation form: motivos, then SOAP, preventive applications,
 * follow-up, vital signs and physical exam, plus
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
  const required = requiredFields(form.values.reasons);
  const usual = openSections(form.values.reasons);
  const isOpen = (section: FormSection) => usual.has(section) || hasErrors(section, form.fieldErrors);
  const frame = (section: FormSection) => ({
    collapsed: !isOpen(section),
    hasData: storedData(section, form.baseline),
  });

  function renderSection(section: FormSection) {
    switch (section) {
      case "vaccines":
      case "antiparasitic":
        return (
          <PreventiveSection
            key={section}
            idPrefix={idPrefix}
            field={section}
            value={form.values.text[section]}
            required={required.has(section)}
            errors={form.fieldErrors}
            onChange={(value) => form.setText(section, value)}
            {...frame(section)}
          />
        );
      case "soap":
        return (
          <SoapSection key={section} idPrefix={idPrefix} values={form.values.text} errors={form.fieldErrors} onChange={form.setText} required={required} {...frame(section)} />
        );
      case "followUp":
        return (
          <FollowUpSection key={section} idPrefix={idPrefix} value={form.values.followUpDate} errors={form.fieldErrors} onChange={form.setFollowUpDate} {...frame(section)} />
        );
      case "vitals":
        return (
          <VitalSignsSection
            key={section}
            idPrefix={idPrefix}
            values={form.values.vitals}
            errors={form.fieldErrors}
            onChange={form.setVital}
            mucousMembranes={form.values.mucousMembranes}
            dehydration={form.values.dehydration}
            onMucousMembranesChange={(value) => form.setChoice("mucousMembranes", value)}
            onDehydrationChange={(value) => form.setChoice("dehydration", value)}
            required={required}
            {...frame(section)}
          />
        );
      case "physicalExam":
        return (
          <PhysicalExamSection
            key={section}
            idPrefix={idPrefix}
            values={form.values.exam}
            storedExam={form.baseline.storedExam}
            errors={form.fieldErrors}
            onStatusChange={form.setExamStatus}
            onNotesChange={form.setExamNotes}
            {...frame(section)}
          />
        );
    }
  }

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
        <div className={styles.reasons}>
          <ReasonsSection idPrefix={idPrefix} value={form.values.reasons} errors={form.fieldErrors} onChange={form.setReasons} />
        </div>
        {/* Two columns on a wide desktop: what the vet writes | measurements; stacked otherwise. */}
        <div className={styles.side}>{ordered(["vaccines", "antiparasitic", "soap", "followUp"], isOpen).map(renderSection)}</div>
        <div className={styles.side}>{ordered(["vitals", "physicalExam"], isOpen).map(renderSection)}</div>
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
