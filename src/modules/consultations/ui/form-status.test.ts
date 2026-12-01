import { describe, expect, it } from "vitest";
import { SAVING_STATUS, statusFromResult } from "./form-status";

const receipt = { id: "c1", patientId: "p1", status: "DRAFT" as const, version: 4, savedAt: "2026-11-15T16:42:00.000Z" };

describe("statusFromResult", () => {
  it("success: saved time in El Salvador", () => {
    expect(statusFromResult("update", { ok: true, data: receipt, viewRefreshed: true })).toEqual({
      tone: "success",
      message: "Borrador guardado a las 10:42 a. m.",
    });
  });

  it("never doubles the period after a. m. / p. m.", () => {
    const evening = statusFromResult("update", { ok: true, data: { ...receipt, savedAt: "2026-11-16T02:05:00.000Z" }, viewRefreshed: true });
    expect(evening.message).toBe("Borrador guardado a las 8:05 p. m.");
    expect(evening.message).not.toMatch(/\.\.$/);
  });

  it("success without view refresh: still saved, asks only to refresh the view", () => {
    const status = statusFromResult("create", { ok: true, data: receipt, viewRefreshed: false });
    expect(status.tone).toBe("info");
    expect(status.message).toMatch(/^Borrador creado a las .+ Los cambios están guardados; actualiza la página/);
  });

  it("close success", () => {
    expect(statusFromResult("close", { ok: true, data: { ...receipt, status: "CLOSED" }, viewRefreshed: true }).message).toMatch(
      /^Consulta cerrada a las/,
    );
  });

  it("validation: the safe message plus form-level errors", () => {
    expect(
      statusFromResult("update", {
        ok: false,
        code: "INVALID_INPUT",
        message: "Revisa los campos marcados.",
        fieldErrors: { weightKg: ["El peso debe ser un número."] },
        formErrors: ["No hay cambios para guardar."],
      }),
    ).toEqual({ tone: "error", message: "Revisa los campos marcados. No hay cambios para guardar." });
  });

  it("conflict: a warning that says local changes are kept and unsaved", () => {
    const status = statusFromResult("update", {
      ok: false,
      code: "STALE_VERSION",
      message: "Otra persona guardó cambios en esta consulta.",
      expectedVersion: 3,
      currentVersion: 4,
    });
    expect(status).toEqual({
      tone: "warning",
      title: "Hay cambios más recientes",
      message: "Otra persona guardó cambios en esta consulta. Tus cambios siguen en el formulario y no se han guardado.",
    });
  });

  it.each(["FORBIDDEN", "CLOSED", "NOT_FOUND", "UNEXPECTED"] as const)("%s: an error with the result's own message", (code) => {
    expect(statusFromResult("update", { ok: false, code, message: "Mensaje seguro." })).toEqual({ tone: "error", message: "Mensaje seguro." });
  });

  it("saving status is informative", () => {
    expect(SAVING_STATUS).toEqual({ tone: "info", message: "Guardando…" });
  });
});
