import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLayoutEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ConsultationActionResult, ConsultationWriteReceipt } from "../../actions/action-result";
import { consultationDetail, FIXTURE_CONSULTATION, FIXTURE_PATIENT } from "../../ui/test-fixtures";
import { ConsultationForm } from "./ConsultationForm";
import { useConsultationForm, type ConsultationFormState, type UseConsultationFormOptions } from "./useConsultationForm";

/** The latest hook state, published after each commit, to drive prepare / applyResult like a screen would. */
const harness = { form: undefined as unknown as ConsultationFormState };

function Harness({ options, busy, disabled, onSubmit }: { options: UseConsultationFormOptions; busy?: boolean; disabled?: boolean; onSubmit?: () => void }) {
  const state = useConsultationForm(options);
  useLayoutEffect(() => {
    harness.form = state;
  });
  return (
    <ConsultationForm
      form={state}
      idPrefix="t"
      busy={busy}
      disabled={disabled}
      onSubmit={onSubmit}
      statusActions={state.conflictVersion !== null ? <button type="button">Cargar versión actual</button> : null}
      actions={
        <button type="submit" disabled={busy || state.readOnly}>
          Guardar borrador
        </button>
      }
    />
  );
}

const editOptions = (overrides = {}): UseConsultationFormOptions => ({ mode: "edit", detail: consultationDetail(overrides) });

function ok(version: number, status: "DRAFT" | "CLOSED" = "DRAFT"): ConsultationActionResult<ConsultationWriteReceipt> {
  return {
    ok: true,
    viewRefreshed: true,
    data: { id: FIXTURE_CONSULTATION, patientId: FIXTURE_PATIENT, status, version, savedAt: "2026-11-15T16:42:00.000Z" },
  };
}

const textbox = (name: string | RegExp) => screen.getByRole("textbox", { name });

describe("structure and accessibility", () => {
  it("keeps every control name of the single-column layout in the two-column layout (same form, CSS only)", () => {
    render(<Harness options={editOptions()} />);
    const form = document.querySelector("form")!;
    const names = Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"), (control) => control.name);
    const systems = ["piel_y_anexos", "ojos", "oidos", "cavidad_oral_y_dientes", "linfonodos", "cardiovascular", "respiratorio", "digestivo_abdomen", "urogenital", "musculoesqueletico", "nervioso"];
    expect(names).toEqual([
      ...Array(7).fill("t-reasons"),
      // Without motivos the consultation rule applies: SOAP and follow-up open, preventive sections collapsed after them.
      ...["chiefComplaint", "subjective", "objective", "diagnosis", "plan", "followUpDate", "vaccines", "antiparasitic"].map((key) => `t-${key}`),
      ...["weightKg", "temperatureC", "heartRateBpm", "respiratoryRateRpm", "capillaryRefillSec"].map((key) => `t-${key}`),
      ...Array(6).fill("t-mucousMembranes"),
      ...Array(5).fill("t-dehydration"),
      ...systems.flatMap((key) => Array(3).fill(`t-exam-${key}`)),
    ]);
    // Vital signs and the exam share the second column; SOAP stays first in reading order.
    const vitals = screen.getByRole("region", { name: "Signos vitales" });
    const exam = screen.getByRole("region", { name: "Examen físico por sistemas" });
    expect(vitals.parentElement).toBe(exam.parentElement);
    expect(screen.getByRole("region", { name: "Motivo y notas SOAP" }).compareDocumentPosition(vitals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("compact vital rows keep the decimal keypad and the spoken unit", () => {
    render(<Harness options={editOptions()} />);
    const weight = textbox("Peso");
    expect(weight).toHaveAttribute("inputmode", "decimal");
    expect(weight).toHaveAccessibleDescription(/en kilogramos/);
  });

  it("renders the three labelled sections", () => {
    render(<Harness options={editOptions()} />);
    expect(screen.getByRole("region", { name: "Motivo y notas SOAP" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Signos vitales" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Examen físico por sistemas" })).toBeInTheDocument();
  });

  it("gives every control an accessible name and groups each body system", () => {
    render(<Harness options={editOptions()} />);
    for (const control of [...screen.getAllByRole("textbox"), ...screen.getAllByRole("radio")]) {
      expect(control).toHaveAccessibleName();
    }
    const exam = screen.getByRole("region", { name: "Examen físico por sistemas" });
    const groups = within(exam).getAllByRole("group");
    expect(groups.map((g) => g.querySelector("legend")?.textContent)).toEqual([
      "Piel y anexos",
      "Ojos",
      "Oídos",
      "Cavidad oral y dientes",
      "Linfonodos",
      "Cardiovascular",
      "Respiratorio",
      "Digestivo / Abdomen",
      "Urogenital",
      "Musculoesquelético",
      "Nervioso",
    ]);
    for (const group of groups) expect(within(group).getAllByRole("radio")).toHaveLength(3);
  });

  it("has the five SOAP fields and the five vital signs of the schema", () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    for (const name of ["Motivo de consulta", "S — Anamnesis", "O — Hallazgos objetivos", "A — Diagnóstico", "P — Plan"]) {
      expect(textbox(name)).toBeInTheDocument();
    }
    for (const name of ["Peso", "Temperatura", "Fr. C. (frecuencia cardiaca)", "Fr. R. (frecuencia respiratoria)", "T.LL.C. (llenado capilar)"]) {
      expect(textbox(name)).toBeInTheDocument();
    }
  });

  it("marks only chief complaint, diagnosis and plan as required to close, without native required", () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    expect(screen.getAllByText("Obligatorio para cerrar")).toHaveLength(3);
    for (const name of ["Motivo de consulta", "A — Diagnóstico", "P — Plan"]) {
      // Announced with the field, not only shown next to the label.
      expect(textbox(name)).toHaveAccessibleDescription(/^Obligatorio para cerrar/);
      expect(textbox(name)).not.toBeRequired();
    }
    for (const name of ["S — Anamnesis", "O — Hallazgos objetivos", "Peso"]) {
      expect(textbox(name)).not.toHaveAccessibleDescription(/Obligatorio para cerrar/);
    }
  });

  it("has a single live status region", () => {
    render(<Harness options={editOptions()} />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("starts keyboard navigation at the motivos", async () => {
    render(<Harness options={editOptions()} />);
    await userEvent.tab();
    expect(screen.getByRole("checkbox", { name: "Consulta" })).toHaveFocus();
  });
});

describe("editing and pending changes", () => {
  it("loads the stored values and shows no pending changes", () => {
    render(<Harness options={editOptions()} />);
    expect(textbox("Motivo de consulta")).toHaveValue("Cojera");
    expect(textbox("Peso")).toHaveValue("4.2");
    expect(screen.queryByText("Tienes cambios sin guardar.")).not.toBeInTheDocument();
    expect(harness.form.prepare("update")).toBeNull(); // nothing to save
  });

  it("edits SOAP, shows the pending indicator (not announced) and sends only the change", async () => {
    render(<Harness options={editOptions()} />);
    await userEvent.type(textbox("P — Plan"), "Control en 7 días");
    const pending = screen.getByText("Tienes cambios sin guardar.");
    expect(pending.closest("[role=status]")).toBeNull();
    expect(harness.form.prepare("update")?.input).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Control en 7 días" });
  });

  it("sends null for an emptied field and nothing for untouched ones", async () => {
    render(<Harness options={editOptions()} />);
    await userEvent.clear(textbox("S — Anamnesis"));
    expect(harness.form.prepare("update")?.input).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 3, subjective: null });
  });

  it("keeps decimals with comma or dot as typed", async () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    await userEvent.type(textbox("Peso"), "4,25");
    await userEvent.type(textbox("Temperatura"), "38.5");
    expect(textbox("Peso")).toHaveValue("4,25");
    expect(harness.form.prepare("create")?.input).toEqual({ patientId: FIXTURE_PATIENT, weightKg: "4,25", temperatureC: "38.5" });
  });

  it("submits on Enter in a single-line field, through the screen's handler", async () => {
    const onSubmit = vi.fn();
    render(<Harness options={editOptions()} onSubmit={onSubmit} />);
    await userEvent.type(textbox("Motivo de consulta"), "{enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("physical exam states and observations", () => {
  it("shows observations for Anormal, keeps them when switching to Normal and sends a compatible entry", async () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    const ears = screen.getByRole("group", { name: "Oídos" });

    await userEvent.click(within(ears).getByRole("radio", { name: "Anormal" }));
    await userEvent.type(textbox("Hallazgos — Oídos"), "Otitis externa");

    await userEvent.click(within(ears).getByRole("radio", { name: "Normal" }));
    expect(screen.queryByRole("textbox", { name: "Hallazgos — Oídos" })).not.toBeInTheDocument();
    expect(within(ears).getByText(/Tus observaciones se conservan en el formulario, pero no se guardarán/)).toBeInTheDocument();
    expect(harness.form.prepare("create")?.input).toEqual({ patientId: FIXTURE_PATIENT, physicalExam: { oidos: { status: "normal" } } });

    await userEvent.click(within(ears).getByRole("radio", { name: "Anormal" }));
    expect(textbox("Hallazgos — Oídos")).toHaveValue("Otitis externa");
    expect(harness.form.prepare("create")?.input).toMatchObject({ physicalExam: { oidos: { status: "abnormal", notes: "Otitis externa" } } });
  });

  it("asks why for No evaluado and leaves sin registrar out of the payload", async () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    const nervous = screen.getByRole("group", { name: "Nervioso" });
    await userEvent.click(within(nervous).getByRole("radio", { name: "No evaluado" }));
    await userEvent.type(textbox("Motivo por el que no se evaluó — Nervioso"), "Paciente agresivo");
    expect(harness.form.prepare("create")?.input).toMatchObject({ physicalExam: { nervioso: { status: "not_evaluated", notes: "Paciente agresivo" } } });

    await userEvent.click(within(nervous).getByRole("button", { name: "Quitar selección" }));
    expect(harness.form.prepare("create")?.input).toEqual({ patientId: FIXTURE_PATIENT });
  });

  it("shows an observation stored under Normal read-only and resends it untouched", async () => {
    render(<Harness options={editOptions({ physicalExam: { ojos: { status: "normal", notes: "Guardada antes" }, extra_sistema: { status: "normal" } } })} />);
    const eyes = screen.getByRole("group", { name: "Ojos" });
    expect(within(eyes).getByText("Guardada antes")).toBeInTheDocument();
    expect(within(eyes).queryByRole("textbox")).not.toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("group", { name: "Cardiovascular" })).getByRole("radio", { name: "Normal" }));
    expect(harness.form.prepare("update")?.input).toMatchObject({
      physicalExam: {
        ojos: { status: "normal", notes: "Guardada antes" },
        extra_sistema: { status: "normal" },
        cardiovascular: { status: "normal" },
      },
    });
  });
});

describe("save results", () => {
  it("validation errors: the text stays, the field is invalid and described by the message", async () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    await userEvent.type(textbox("Peso"), ",");
    const prepared = harness.form.prepare("create")!;
    act(() =>
      harness.form.applyResult(prepared, {
        ok: false,
        code: "INVALID_INPUT",
        message: "Revisa los campos marcados.",
        fieldErrors: { weightKg: ["El peso debe ser un número."] },
        formErrors: [],
      }),
    );
    const weight = textbox("Peso");
    expect(weight).toHaveValue(",");
    expect(weight).toHaveAttribute("aria-invalid", "true");
    expect(weight).toHaveAccessibleDescription(/El peso debe ser un número\./);
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa los campos marcados.");
  });

  it("success: new version, no pending changes, edits made while saving stay pending", async () => {
    render(<Harness options={editOptions()} />);
    await userEvent.type(textbox("P — Plan"), "Plan A");
    const prepared = harness.form.prepare("update")!;
    await userEvent.type(textbox("A — Diagnóstico"), "Gastritis"); // typed while saving
    act(() => harness.form.applyResult(prepared, ok(4)));

    expect(harness.form.version).toBe(4);
    expect(screen.getByRole("status")).toHaveTextContent("Borrador guardado a las 10:42 a. m.");
    expect(harness.form.prepare("update")?.input).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 4, diagnosis: "Gastritis" });
  });

  it("STALE_VERSION: keeps every local value, blocks saving and offers an explicit reload", async () => {
    render(<Harness options={editOptions()} />);
    await userEvent.type(textbox("P — Plan"), "Mi plan local");
    const prepared = harness.form.prepare("update")!;
    act(() =>
      harness.form.applyResult(prepared, {
        ok: false,
        code: "STALE_VERSION",
        message: "Otra persona guardó cambios en esta consulta.",
        expectedVersion: 3,
        currentVersion: 4,
      }),
    );

    expect(textbox("P — Plan")).toHaveValue("Mi plan local");
    expect(screen.getByText("Tienes cambios sin guardar.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Hay cambios más recientes");
    expect(screen.getByRole("status")).toHaveTextContent("Tus cambios siguen en el formulario y no se han guardado.");
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
    expect(harness.form.conflictVersion).toBe(4);
    expect(harness.form.prepare("update")).toBeNull();
    expect(harness.form.prepare("close")).toBeNull();

    // Explicit reload replaces the form with the server copy.
    act(() => harness.form.loadDetail(consultationDetail({ version: 4, plan: "Plan de otra persona" })));
    expect(textbox("P — Plan")).toHaveValue("Plan de otra persona");
    expect(harness.form.conflictVersion).toBeNull();
    expect(harness.form.version).toBe(4);
  });

  it("create mode can't update or close before the draft exists; after creating it edits that draft", async () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT }} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    expect(harness.form.prepare("update")).toBeNull();
    expect(harness.form.prepare("close")).toBeNull();
    const prepared = harness.form.prepare("create")!;
    act(() => harness.form.applyResult(prepared, ok(1)));
    expect(harness.form.prepare("create")).toBeNull();
    expect(harness.form.prepare("close")?.input).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 1 });
  });
});

describe("read-only and busy", () => {
  it("a CLOSED consultation is read-only: every control disabled, nothing can change or be prepared", () => {
    render(<Harness options={editOptions({ status: "CLOSED", closedAt: new Date("2026-11-15T16:00:00Z"), diagnosis: "Gastritis", plan: "Dieta" })} />);
    expect(screen.getByText(/Consulta cerrada: solo lectura/)).toBeInTheDocument();
    for (const control of [...screen.getAllByRole("textbox"), ...screen.getAllByRole("radio")]) expect(control).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Quitar selección" })).not.toBeInTheDocument();

    act(() => harness.form.setText("plan", "Intento de cambio"));
    expect(textbox("P — Plan")).toHaveValue("Dieta");
    expect(harness.form.prepare("update")).toBeNull();
    expect(harness.form.prepare("close")).toBeNull();
    expect(screen.queryByText("Tienes cambios sin guardar.")).not.toBeInTheDocument();
  });

  it("closing successfully turns the form read-only", async () => {
    render(<Harness options={editOptions({ diagnosis: "Gastritis", plan: "Dieta" })} />);
    const prepared = harness.form.prepare("close")!;
    act(() => harness.form.applyResult(prepared, ok(4, "CLOSED")));
    expect(harness.form.readOnly).toBe(true);
    expect(textbox("P — Plan")).toBeDisabled();
  });

  it("disabled locks every control, keeps the values visible and does not mark the form busy", async () => {
    const onSubmit = vi.fn();
    render(<Harness options={editOptions()} disabled onSubmit={onSubmit} />);
    expect(textbox("Motivo de consulta")).toBeDisabled();
    expect(textbox("Motivo de consulta")).toHaveValue("Cojera");
    expect(document.querySelector("form")).not.toHaveAttribute("aria-busy");
    act(() => document.querySelector("form")!.requestSubmit());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("busy disables the controls (no duplicate submissions while saving)", () => {
    render(<Harness options={editOptions()} busy />);
    expect(textbox("Motivo de consulta")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar borrador" })).toBeDisabled();
    expect(document.querySelector("form")).toHaveAttribute("aria-busy", "true");
  });
});

/**
 * AUD-02: «Observación guardada» must reflect what is persisted (baseline.storedExam),
 * never text that is only retained locally and was left out of the payload.
 */
describe("AUD-02: persisted vs locally retained exam observations", () => {
  const SAVED_LABEL = "Observación guardada:";
  const RETAINED = /Tus observaciones se conservan en el formulario, pero no se guardarán/;
  const group = (name: string) => screen.getByRole("group", { name });

  /** Anormal → type → Normal on a system, leaving the text retained locally. */
  async function retainOn(system: string, notes: string) {
    const g = group(system);
    await userEvent.click(within(g).getByRole("radio", { name: "Anormal" }));
    await userEvent.type(textbox(`Hallazgos — ${system}`), notes);
    await userEvent.click(within(g).getByRole("radio", { name: "Normal" }));
  }

  /** Prepares an update, checks its exam payload, and applies a confirmed save. */
  function saveExpectingExam(expectedExam: unknown, version = 4) {
    const prepared = harness.form.prepare("update")!;
    expect(prepared.input.physicalExam).toEqual(expectedExam);
    act(() => harness.form.applyResult(prepared, ok(version)));
  }

  it("T1: a new observation retained under Normal is not shown as saved after a successful save", async () => {
    render(<Harness options={editOptions({ physicalExam: null })} />);
    await retainOn("Oídos", "Otitis externa");
    saveExpectingExam({ oidos: { status: "normal" } }); // excluded from the payload

    const ears = group("Oídos");
    expect(within(ears).queryByText(SAVED_LABEL)).not.toBeInTheDocument();
    expect(within(ears).getByText(RETAINED)).toBeInTheDocument(); // still identified as local, not persisted
  });

  it("T2: an observation persisted under Anormal stops counting as saved once Normal is saved", async () => {
    render(<Harness options={editOptions({ physicalExam: { oidos: { status: "abnormal", notes: "Otitis" } } })} />);
    await userEvent.click(within(group("Oídos")).getByRole("radio", { name: "Normal" }));
    saveExpectingExam({ oidos: { status: "normal" } }); // the stored observation is removed

    const ears = group("Oídos");
    expect(within(ears).queryByText(SAVED_LABEL)).not.toBeInTheDocument();
    expect(within(ears).getByText(RETAINED)).toBeInTheDocument(); // the text may stay in memory
  });

  it("T3: after that save, going back to Anormal brings the local text back and sends it", async () => {
    render(<Harness options={editOptions({ physicalExam: { oidos: { status: "abnormal", notes: "Otitis" } } })} />);
    await userEvent.click(within(group("Oídos")).getByRole("radio", { name: "Normal" }));
    saveExpectingExam({ oidos: { status: "normal" } });

    await userEvent.click(within(group("Oídos")).getByRole("radio", { name: "Anormal" }));
    expect(textbox("Hallazgos — Oídos")).toHaveValue("Otitis");
    expect(harness.form.prepare("update")?.input.physicalExam).toEqual({ oidos: { status: "abnormal", notes: "Otitis" } });
  });

  it("T4: an observation really stored under Normal stays identified as saved, also after saving another field", async () => {
    render(<Harness options={editOptions({ physicalExam: { ojos: { status: "normal", notes: "Guardada antes" } } })} />);
    const eyes = () => group("Ojos");
    expect(within(eyes()).getByText(SAVED_LABEL)).toBeInTheDocument();
    expect(within(eyes()).getByText("Guardada antes")).toBeInTheDocument();

    await userEvent.type(textbox("P — Plan"), "Control");
    const prepared = harness.form.prepare("update")!;
    expect(prepared.input).not.toHaveProperty("physicalExam"); // untouched: not resent
    act(() => harness.form.applyResult(prepared, ok(4)));

    expect(within(eyes()).getByText(SAVED_LABEL)).toBeInTheDocument();
    expect(within(eyes()).queryByText(RETAINED)).not.toBeInTheDocument();
  });

  it("T5: reloading the persisted version (no observation) shows no saved label and no discarded text", async () => {
    render(<Harness options={editOptions({ physicalExam: null })} />);
    await retainOn("Oídos", "Otitis externa");
    saveExpectingExam({ oidos: { status: "normal" } });

    act(() => harness.form.loadDetail(consultationDetail({ version: 4, physicalExam: { oidos: { status: "normal" } } })));
    const ears = group("Oídos");
    expect(within(ears).queryByText(SAVED_LABEL)).not.toBeInTheDocument();
    expect(within(ears).queryByText(RETAINED)).not.toBeInTheDocument();
    expect(screen.queryByText("Otitis externa")).not.toBeInTheDocument();
    await userEvent.click(within(ears).getByRole("radio", { name: "Anormal" }));
    expect(textbox("Hallazgos — Oídos")).toHaveValue(""); // discarded text doesn't come back
  });

  it("T6: a save without effective changes (same version) with retained text shows no saved label", async () => {
    render(<Harness options={editOptions({ physicalExam: { oidos: { status: "normal" } } })} />);
    await retainOn("Oídos", "Otitis externa"); // exam back to what is stored: not an effective change
    await userEvent.type(textbox("P — Plan"), " ");
    const prepared = harness.form.prepare("update")!;
    expect(prepared.input).not.toHaveProperty("physicalExam");
    act(() => harness.form.applyResult(prepared, ok(3))); // server wrote nothing: same version

    const ears = group("Oídos");
    expect(within(ears).queryByText(SAVED_LABEL)).not.toBeInTheDocument();
    expect(within(ears).getByText(RETAINED)).toBeInTheDocument();
  });
});

describe("sections by motivo", () => {
  const collapsed = (title: string) => screen.getByText(title, { selector: "h2" }).closest("details");

  it("a vaccine visit opens «Vacunas aplicadas» and marks it and the weight as required; SOAP and the exam stay collapsed", () => {
    render(<Harness options={editOptions({ reasons: ["VACCINATION"], chiefComplaint: null, subjective: null })} />);
    expect(screen.getByRole("region", { name: "Vacunas aplicadas" })).toBeInTheDocument();
    expect(textbox(/Vacunas aplicadas/)).toHaveAccessibleDescription(/Obligatorio para cerrar/);
    expect(textbox(/^Peso/)).toHaveAccessibleDescription(/Obligatorio para cerrar/);
    expect(collapsed("Motivo y notas SOAP")).not.toHaveAttribute("open");
    expect(collapsed("Examen físico por sistemas")).not.toHaveAttribute("open");
  });

  it("a collapsed section that already has data starts open, and can be expanded to record an unusual case", async () => {
    render(<Harness options={editOptions({ reasons: ["VACCINATION"] })} />);
    // The fixture has a chief complaint: SOAP holds data, so it starts open.
    expect(collapsed("Motivo y notas SOAP")).toHaveAttribute("open");
    const antiparasitic = collapsed("Antiparasitario aplicado")!;
    expect(antiparasitic).not.toHaveAttribute("open");
    await userEvent.click(within(antiparasitic).getByText("Antiparasitario aplicado", { selector: "h2" }));
    expect(antiparasitic).toHaveAttribute("open");
  });

  it("toggling a motivo changes what is required, and is a pending change", async () => {
    render(<Harness options={editOptions()} />);
    expect(screen.queryByRole("region", { name: "Antiparasitario aplicado" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Antiparasitario" }));
    expect(screen.getByRole("region", { name: "Antiparasitario aplicado" })).toBeInTheDocument();
    expect(harness.form.dirty).toBe(true);
    expect(harness.form.changes).toEqual({ reasons: ["DEWORMING"] });
  });

  it("new consultation: the arrival's motivos are prefilled and nothing is pending", () => {
    render(<Harness options={{ mode: "create", patientId: FIXTURE_PATIENT, initialReasons: ["DEWORMING"] }} />);
    expect(screen.getByRole("checkbox", { name: "Antiparasitario" })).toBeChecked();
    expect(harness.form.dirty).toBe(false);
  });
});

describe("mucosas and dehydration", () => {
  it("picks one value per group as chips, and «Quitar selección» clears it", async () => {
    render(<Harness options={editOptions()} />);
    const mucosas = screen.getByRole("group", { name: /Coloración de mucosas/ });
    await userEvent.click(within(mucosas).getByRole("radio", { name: "Rosadas pálidas" }));
    expect(harness.form.changes).toEqual({ mucousMembranes: "PALE_PINK" });
    await userEvent.click(within(mucosas).getByRole("radio", { name: "Ictéricas" }));
    expect(within(mucosas).getByRole("radio", { name: "Rosadas pálidas" })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Quitar selección" }));
    expect(harness.form.changes).toEqual({});
    expect(within(mucosas).getByRole("radio", { name: "Rosadas" })).toHaveFocus();
  });

  it("dehydration is its own group", async () => {
    render(<Harness options={editOptions({ dehydration: "FROM_7_TO_8" })} />);
    expect(within(screen.getByRole("group", { name: /% de deshidratación/ })).getByRole("radio", { name: "7 – 8 %" })).toBeChecked();
  });
});
