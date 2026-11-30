import { describe, expect, it } from "vitest";
import { buildCreateInput, buildUpdateInput, baselineFromDetail, emptyBaseline, formChanges } from "@/modules/consultations/ui/form-model";
import { consultationDetail } from "@/modules/consultations/ui/test-fixtures";
import { FIELD_TYPE } from "../constants";
import type { FormDefinitionV1 } from "./schema";
import { isEmptyUi, sameUi, toUiValues, uiPatch } from "./ui-values";

const definition: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [
    {
      key: "s",
      title: "S",
      fields: [
        { key: "peso", type: FIELD_TYPE.NUMBER, label: "Peso", required: false, unit: "kg" },
        { key: "nota", type: FIELD_TYPE.SHORT_TEXT, label: "Nota", required: false },
        { key: "ref", type: FIELD_TYPE.BOOLEAN, label: "Ref", required: false },
      ],
    },
  ],
};
const form = { versionId: "0d4f2a6e-7b1c-4c8e-9a3d-5e6f7a8b9c0d", definition };

describe("ui values", () => {
  it("empty: blank text, empty lists, «Otro» without text; No is an answer", () => {
    expect(isEmptyUi("  ")).toBe(true);
    expect(isEmptyUi([])).toBe(true);
    expect(isEmptyUi({ selected: [], other: " " })).toBe(true);
    expect(isEmptyUi(false)).toBe(false);
    expect(sameUi(undefined, "")).toBe(true);
  });

  it("stored values as form state: numbers as text, retired keys left out", () => {
    expect(toUiValues(definition, { peso: 4.5, nota: "x", retirado: "y" })).toEqual({ peso: "4.5", nota: "x" });
  });

  it("patch: only changed keys; emptied = null", () => {
    expect(uiPatch({ peso: "4.5", nota: "x" }, { peso: "4,5", nota: "", ref: false })).toEqual({ peso: "4,5", nota: null, ref: false });
    expect(uiPatch({ nota: "x" }, { nota: "x" })).toEqual({});
  });
});

describe("consultation form model with configurable fields", () => {
  it("create sends the visit, the form version and only answered fields", () => {
    const values = { ...emptyBaseline(form).values, custom: { peso: "3", nota: "" } };
    expect(buildCreateInput("p1", values, { visitId: "v1", form })).toEqual({
      patientId: "p1",
      visitId: "v1",
      formVersionId: form.versionId,
      fieldValues: { peso: "3" },
    });
  });

  it("update sends a patch with the rendered version; nothing when unchanged", () => {
    const baseline = baselineFromDetail(consultationDetail({ fieldValues: { peso: 4, nota: "x" } }), form);
    expect(baseline.values.custom).toEqual({ peso: "4", nota: "x" });
    expect(formChanges(baseline.values, baseline)).toEqual({});
    const values = { ...baseline.values, custom: { ...baseline.values.custom, nota: "y" } };
    expect(buildUpdateInput("c1", 3, values, baseline)).toEqual({ id: "c1", expectedVersion: 3, fieldValues: { nota: "y" }, formVersionId: form.versionId });
  });

  it("without a rendered form nothing changes (screens and tests that don't pass one)", () => {
    const baseline = baselineFromDetail(consultationDetail({ fieldValues: { peso: 4 } }));
    expect(baseline.values.custom).toBeUndefined();
    expect(formChanges(baseline.values, baseline)).toEqual({});
  });
});
