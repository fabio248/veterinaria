import { describe, expect, it } from "vitest";
import { FIELD_TYPE } from "../constants";
import { DEFAULT_CONSULTATION_FORM } from "./default-forms";
import type { FieldDefinition, FormDefinitionV1 } from "./schema";
import {
  formatFieldValue,
  hasAnswer,
  mergeFieldValues,
  missingRequired,
  normalizeFieldValue,
  retiredKeys,
  validateFieldValuesPatch,
} from "./values";

const select: FieldDefinition = {
  key: "mucosas",
  type: FIELD_TYPE.SELECT,
  label: "Mucosas",
  required: true,
  options: [
    { key: "rosadas", label: "Rosadas" },
    { key: "palidas", label: "Pálidas" },
  ],
  allowOther: true,
};
const multi: FieldDefinition = {
  key: "examenes",
  type: FIELD_TYPE.MULTISELECT,
  label: "Exámenes",
  required: false,
  allowOther: true,
  options: [
    { key: "heces", label: "Heces" },
    { key: "orina", label: "Orina" },
    { key: "no_se_realizo", label: "No se realizó", exclusive: true },
  ],
};
const number: FieldDefinition = { key: "peso", type: FIELD_TYPE.NUMBER, label: "Peso", required: false, unit: "kg", min: 0 };
const integer: FieldDefinition = { key: "fc", type: FIELD_TYPE.NUMBER, label: "FC", required: false, integer: true };
const yesNo: FieldDefinition = { key: "ref", type: FIELD_TYPE.BOOLEAN, label: "Referencia", required: false, detailWhenYes: { label: "Especifique" } };
const date: FieldDefinition = { key: "seguimiento", type: FIELD_TYPE.DATE, label: "Seguimiento", required: false };
const text: FieldDefinition = { key: "nota", type: FIELD_TYPE.SHORT_TEXT, label: "Nota", required: false };

const definition: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [{ key: "s", title: "S", fields: [select, multi, number, integer, yesNo, date, text] }],
};

describe("normalizeFieldValue", () => {
  it("text: trims, blank clears, caps length", () => {
    expect(normalizeFieldValue(text, "  hola ")).toEqual({ ok: true, value: "hola" });
    expect(normalizeFieldValue(text, "   ")).toEqual({ ok: true, value: null });
    expect(normalizeFieldValue(text, "x".repeat(2_001)).ok).toBe(false);
    expect(normalizeFieldValue(text, 5).ok).toBe(false);
  });

  it("number: accepts numbers and typed text with a comma, checks integer and bounds", () => {
    expect(normalizeFieldValue(number, "4,5")).toEqual({ ok: true, value: 4.5 });
    expect(normalizeFieldValue(number, "")).toEqual({ ok: true, value: null });
    expect(normalizeFieldValue(number, -1).ok).toBe(false);
    expect(normalizeFieldValue(number, "abc").ok).toBe(false);
    expect(normalizeFieldValue(integer, 80.5).ok).toBe(false);
    expect(normalizeFieldValue(integer, 80)).toEqual({ ok: true, value: 80 });
  });

  it("date: only real calendar dates", () => {
    expect(normalizeFieldValue(date, "2026-12-01")).toEqual({ ok: true, value: "2026-12-01" });
    expect(normalizeFieldValue(date, "2026-02-30").ok).toBe(false);
    expect(normalizeFieldValue(date, "01/12/2026").ok).toBe(false);
  });

  it("boolean: Sí/No, and Sí with detail", () => {
    expect(normalizeFieldValue(yesNo, false)).toEqual({ ok: true, value: false });
    expect(normalizeFieldValue(yesNo, { value: true, detail: " Clínica X " })).toEqual({ ok: true, value: { value: true, detail: "Clínica X" } });
    expect(normalizeFieldValue(yesNo, { value: true, detail: "" })).toEqual({ ok: true, value: true });
    expect(normalizeFieldValue(yesNo, "sí").ok).toBe(false);
  });

  it("select: known options and «Otro»", () => {
    expect(normalizeFieldValue(select, "palidas")).toEqual({ ok: true, value: "palidas" });
    expect(normalizeFieldValue(select, "ictericas").ok).toBe(false);
    expect(normalizeFieldValue(select, { other: "Congestivas" })).toEqual({ ok: true, value: { other: "Congestivas" } });
    expect(normalizeFieldValue({ ...select, allowOther: false }, { other: "x" }).ok).toBe(false);
  });

  it("multiselect: canonical order, exclusive option, «Otro»", () => {
    expect(normalizeFieldValue(multi, ["orina", "heces", "orina"])).toEqual({ ok: true, value: ["heces", "orina"] });
    expect(normalizeFieldValue(multi, [])).toEqual({ ok: true, value: null });
    expect(normalizeFieldValue(multi, ["no_se_realizo"])).toEqual({ ok: true, value: ["no_se_realizo"] });
    const mixed = normalizeFieldValue(multi, ["heces", "no_se_realizo"]);
    expect(mixed.ok).toBe(false);
    expect(mixed.ok ? "" : mixed.message).toContain("No se realizó");
    expect(normalizeFieldValue(multi, { selected: ["heces"], other: "Biopsia" })).toEqual({ ok: true, value: { selected: ["heces"], other: "Biopsia" } });
    expect(normalizeFieldValue(multi, { selected: ["no_se_realizo"], other: "Biopsia" }).ok).toBe(false);
    expect(normalizeFieldValue(multi, ["desconocida"]).ok).toBe(false);
  });
});

describe("validateFieldValuesPatch", () => {
  it("returns a canonical patch", () => {
    expect(validateFieldValuesPatch(definition, { mucosas: "rosadas", nota: "  ", peso: "3" })).toEqual({
      ok: true,
      patch: { mucosas: "rosadas", nota: null, peso: 3 },
    });
  });

  it("keys errors by field and never echoes unknown key names", () => {
    const result = validateFieldValuesPatch(definition, { mucosas: "x", "<script>": 1 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors["fieldValues.mucosas"]).toHaveLength(1);
    expect(result.errors.fieldValues).toEqual(["1 campo no pertenece a este formulario."]);
    expect(JSON.stringify(result.errors)).not.toContain("script");
  });

  it("rejects a non-object", () => {
    expect(validateFieldValuesPatch(definition, ["x"]).ok).toBe(false);
  });
});

describe("merge, required and retired keys", () => {
  it("merge: null removes, other keys (retired ones too) are kept", () => {
    expect(mergeFieldValues({ viejo: "a", mucosas: "rosadas" }, { mucosas: null, peso: 3 })).toEqual({ viejo: "a", peso: 3 });
  });

  it("hasAnswer: No counts, empty selections don't", () => {
    expect(hasAnswer(false)).toBe(true);
    expect(hasAnswer([])).toBe(false);
    expect(hasAnswer({ selected: [], other: "" })).toBe(false);
    expect(hasAnswer(undefined)).toBe(false);
  });

  it("missingRequired follows the definition order", () => {
    expect(missingRequired(definition, {}).map((field) => field.key)).toEqual(["mucosas"]);
    expect(missingRequired(definition, { mucosas: "rosadas" })).toEqual([]);
  });

  it("retiredKeys lists stored keys the definition no longer has", () => {
    expect(retiredKeys(definition, { mucosas: "rosadas", campo_viejo: "x" })).toEqual(["campo_viejo"]);
  });
});

describe("formatFieldValue", () => {
  it("uses the labels of the definition the value was captured with", () => {
    expect(formatFieldValue(select, "palidas")).toBe("Pálidas");
    expect(formatFieldValue(select, { other: "Congestivas" })).toBe("Otro: Congestivas");
    expect(formatFieldValue(multi, { selected: ["heces"], other: "Biopsia" })).toBe("Heces, Otro: Biopsia");
    expect(formatFieldValue(number, 4.5)).toBe("4.5 kg");
    expect(formatFieldValue(date, "2026-12-01")).toBe("01/12/2026");
    expect(formatFieldValue(yesNo, { value: true, detail: "Clínica X" })).toBe("Sí: Clínica X");
    expect(formatFieldValue(yesNo, false)).toBe("No");
    expect(formatFieldValue(undefined, "rosadas")).toBe("rosadas");
    expect(formatFieldValue(select, null)).toBe("—");
  });

  it("a retired option still shows its old label from the old definition", () => {
    const old = DEFAULT_CONSULTATION_FORM.sections[0].fields.find((field) => field.key === "deshidratacion")!;
    expect(formatFieldValue(old, "mas_15")).toBe("> 15 %");
  });
});
