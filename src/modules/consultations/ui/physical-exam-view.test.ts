import { describe, expect, it } from "vitest";
import { HISTORY_FILTERS, parseHistoryFilter } from "./format";
import { physicalExamView, UNRECOGNIZED_ENTRY_LABEL, unrecordedCatalogSystems } from "./physical-exam-view";

describe("physicalExamView", () => {
  it("is empty without an exam", () => {
    expect(physicalExamView(null)).toEqual([]);
    expect(physicalExamView([])).toEqual([]);
  });

  it("lists recorded catalog systems in exam order, with labels and notes", () => {
    expect(
      physicalExamView({
        nervioso: { status: "not_evaluated", notes: "Paciente agresivo" },
        ojos: { status: "abnormal", notes: "Secreción" },
        piel_y_anexos: { status: "normal" },
      }),
    ).toEqual([
      { key: "piel_y_anexos", label: "Piel y anexos", additional: false, status: "normal", statusLabel: "Normal", notes: null },
      { key: "ojos", label: "Ojos", additional: false, status: "abnormal", statusLabel: "Anormal", notes: "Secreción" },
      { key: "nervioso", label: "Nervioso", additional: false, status: "not_evaluated", statusLabel: "No evaluado", notes: "Paciente agresivo" },
    ]);
  });

  it("adds systems outside the catalog after it, marked as additional", () => {
    const view = physicalExamView({ ojos: { status: "normal" }, sistema_antiguo: { status: "abnormal", notes: "Hallazgo previo" } });
    expect(view.at(-1)).toEqual({
      key: "sistema_antiguo",
      label: "Sistema antiguo",
      additional: true,
      status: "abnormal",
      statusLabel: "Anormal",
      notes: "Hallazgo previo",
    });
  });

  it("flags entries in an unexpected shape without printing them", () => {
    const [entry] = physicalExamView({ ojos: { estado: "raro", detalle: { x: 1 } } });
    expect(entry).toMatchObject({ status: null, statusLabel: UNRECOGNIZED_ENTRY_LABEL, notes: null });
  });

  it("names the catalog systems that weren't recorded", () => {
    expect(unrecordedCatalogSystems({ ojos: { status: "normal" } })).toHaveLength(10);
    expect(unrecordedCatalogSystems(null)).toHaveLength(11);
  });
});

describe("parseHistoryFilter", () => {
  it("accepts the three Spanish URL values and defaults to todas", () => {
    expect(HISTORY_FILTERS.map((f) => parseHistoryFilter(f.value).status)).toEqual([undefined, "DRAFT", "CLOSED"]);
    for (const raw of [undefined, "", "DRAFT", "x", 3]) expect(parseHistoryFilter(raw).value).toBe("todas");
  });
});
