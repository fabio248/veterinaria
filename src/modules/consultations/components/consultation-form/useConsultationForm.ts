"use client";

import { useCallback, useMemo, useState } from "react";
import type { DehydrationLevel, MucousMembraneColor, VisitReason } from "@/generated/prisma/enums";
import type { ConsultationActionResult, ConsultationWriteReceipt } from "../../actions/action-result";
import type { ConsultationTextField, ConsultationVitalField, PhysicalExamStatus } from "../../constants";
import type { ConsultationFieldErrors } from "../../errors";
import type { ConsultationDetail } from "../../types";
import type { PhysicalExamSystemKey } from "../../ui/clinical-catalog";
import type { FormStatusMessage } from "../form/FormStatus";
import {
  baselineAfterSave,
  baselineFromDetail,
  buildCloseInput,
  buildCreateInput,
  buildUpdateInput,
  emptyBaseline,
  formChanges,
  type ConsultationFormBaseline,
  type ConsultationFormValues,
  type RenderedForm,
} from "../../ui/form-model";
import type { UiValue } from "@/modules/forms/definition/ui-values";
import { SAVING_STATUS, statusFromResult, type SaveKind } from "../../ui/form-status";

/** Dynamic expediente: the published form rendered below the core fields, if any. */
type FormContext = { form?: RenderedForm | null };

export type UseConsultationFormOptions =
  /** `initialReasons`: the arrival's motivos, prefilled (not a pending change). */
  | ({ mode: "create"; patientId: string; initialReasons?: readonly VisitReason[] } & FormContext)
  | ({ mode: "edit"; detail: ConsultationDetail } & FormContext);

/** What a save submitted: the payload and the values it was built from. */
export type PreparedSave = { kind: SaveKind; input: Record<string, unknown>; snapshot: ConsultationFormValues };

/**
 * Controlled state of the consultation form. Holds the values, the baseline
 * they are compared with, the version being edited, server field errors and
 * the form-level status. It never calls the server: the screen prepares a
 * payload, calls the action and hands the result back (no autosave, no writes
 * on change).
 *
 * - Failed saves (validation, STALE_VERSION, errors) never touch the values.
 * - A successful save moves the baseline to the values that were submitted,
 *   so edits made while saving stay pending.
 * - A CLOSED consultation is read-only: setters do nothing and nothing can be
 *   prepared.
 * - `loadDetail` replaces everything with a fresh server copy: only on an
 *   explicit user choice (e.g. "Cargar versión actual").
 */
export function useConsultationForm(options: UseConsultationFormOptions) {
  const renderedForm = options.form ?? null;
  // Lazy: the baseline is built once, on mount. `baseline` is still the initial one on that render.
  const [baseline, setBaseline] = useState<ConsultationFormBaseline>(() =>
    options.mode === "edit" ? baselineFromDetail(options.detail, renderedForm) : emptyBaseline(options.initialReasons, renderedForm),
  );
  const [values, setValues] = useState<ConsultationFormValues>(() => baseline.values);
  const [version, setVersion] = useState(options.mode === "edit" ? options.detail.version : 0);
  const [consultationId, setConsultationId] = useState(options.mode === "edit" ? options.detail.id : null);
  const [closed, setClosed] = useState(options.mode === "edit" && options.detail.status === "CLOSED");
  const [fieldErrors, setFieldErrors] = useState<ConsultationFieldErrors>({});
  const [status, setStatus] = useState<FormStatusMessage | null>(null);
  const [conflictVersion, setConflictVersion] = useState<number | null>(null);
  const patientId = options.mode === "create" ? options.patientId : options.detail.patientId;

  const readOnly = closed;
  const changes = useMemo(() => formChanges(values, baseline), [values, baseline]);
  const dirty = Object.keys(changes).length > 0;

  const setText = useCallback(
    (field: ConsultationTextField, value: string) => {
      if (!readOnly) setValues((current) => ({ ...current, text: { ...current.text, [field]: value } }));
    },
    [readOnly],
  );

  const setVital = useCallback(
    (field: ConsultationVitalField, value: string) => {
      if (!readOnly) setValues((current) => ({ ...current, vitals: { ...current.vitals, [field]: value } }));
    },
    [readOnly],
  );

  const setReasons = useCallback(
    (reasons: VisitReason[]) => {
      if (!readOnly) setValues((current) => ({ ...current, reasons }));
    },
    [readOnly],
  );

  const setFollowUpDate = useCallback(
    (followUpDate: string) => {
      if (!readOnly) setValues((current) => ({ ...current, followUpDate }));
    },
    [readOnly],
  );

  /** Mucosas / deshidratación: one choice each, null clears it. */
  const setChoice = useCallback(
    <K extends "mucousMembranes" | "dehydration">(field: K, value: K extends "mucousMembranes" ? MucousMembraneColor | null : DehydrationLevel | null) => {
      if (!readOnly) setValues((current) => ({ ...current, [field]: value }));
    },
    [readOnly],
  );

  /** Changing the status keeps the notes in the form; buildPhysicalExam decides whether they are sent. */
  const setExamStatus = useCallback(
    (system: PhysicalExamSystemKey, value: PhysicalExamStatus | null) => {
      if (!readOnly) {
        setValues((current) => ({ ...current, exam: { ...current.exam, [system]: { ...current.exam[system], status: value } } }));
      }
    },
    [readOnly],
  );

  const setExamNotes = useCallback(
    (system: PhysicalExamSystemKey, notes: string) => {
      if (!readOnly) {
        setValues((current) => ({ ...current, exam: { ...current.exam, [system]: { ...current.exam[system], notes } } }));
      }
    },
    [readOnly],
  );

  /** A configurable field (dynamic expediente); undefined = sin registrar. */
  const setCustom = useCallback(
    (key: string, value: UiValue | undefined) => {
      if (!readOnly) setValues((current) => ({ ...current, custom: { ...current.custom, [key]: value } }));
    },
    [readOnly],
  );

  /**
   * The payload for an action, or null when nothing can be submitted (closed,
   * an unsaved conflict, a save with no changes, or close before the draft exists).
   */
  function prepare(kind: SaveKind): PreparedSave | null {
    if (readOnly || conflictVersion !== null) return null;
    if (kind === "create" || kind === "createClosed") {
      if (options.mode !== "create" || consultationId) return null;
      return {
        kind,
        input: buildCreateInput(patientId, values, { form: renderedForm }),
        snapshot: values,
      };
    }
    if (!consultationId) return null;
    if (kind === "update") {
      if (!dirty) return null;
      return { kind, input: buildUpdateInput(consultationId, version, values, baseline), snapshot: values };
    }
    return { kind, input: buildCloseInput(consultationId, version, values, baseline), snapshot: values };
  }

  function markSaving() {
    setStatus(SAVING_STATUS);
  }

  /**
   * Shows a screen-specific message in the form's single status region (e.g.
   * an uncertain result after a network failure). Values are never changed.
   */
  function showStatus(message: FormStatusMessage) {
    setStatus(message);
  }

  /** Applies an action result. Values are never changed here. */
  function applyResult(prepared: PreparedSave, result: ConsultationActionResult<ConsultationWriteReceipt>) {
    setStatus(statusFromResult(prepared.kind, result));
    if (result.ok) {
      setBaseline((previous) => baselineAfterSave(prepared.snapshot, previous));
      setVersion(result.data.version);
      setConsultationId(result.data.id);
      setClosed(result.data.status === "CLOSED");
      setFieldErrors({});
      return;
    }
    setFieldErrors(result.code === "INVALID_INPUT" ? result.fieldErrors : {});
    if (result.code === "STALE_VERSION") setConflictVersion(result.currentVersion);
  }

  /** Replaces the form with a fresh server copy, discarding unsaved changes. Explicit user action only. */
  function loadDetail(detail: ConsultationDetail) {
    const next = baselineFromDetail(detail, renderedForm);
    setBaseline(next);
    setValues(next.values);
    setVersion(detail.version);
    setConsultationId(detail.id);
    setClosed(detail.status === "CLOSED");
    setFieldErrors({});
    setConflictVersion(null);
    setStatus({ tone: "info", message: "Se cargó la versión actual de la consulta." });
  }

  return {
    values,
    baseline,
    changes,
    dirty,
    readOnly,
    version,
    consultationId,
    patientId,
    fieldErrors,
    status,
    /** Stored version when the last save hit STALE_VERSION; saving stays blocked until loadDetail. */
    conflictVersion,
    setText,
    setVital,
    setReasons,
    setFollowUpDate,
    setChoice,
    setExamStatus,
    setExamNotes,
    setCustom,
    /** The configurable form rendered with the core fields (null = none). */
    renderedForm,
    prepare,
    markSaving,
    showStatus,
    applyResult,
    loadDetail,
  };
}

export type ConsultationFormState = ReturnType<typeof useConsultationForm>;
