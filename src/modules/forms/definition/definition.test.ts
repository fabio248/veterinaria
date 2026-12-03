import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIELD_TYPE } from "../constants";
import { changesForAudit, diffDefinitions, FORM_CHANGE_KIND, slugifyKey, summarizeChanges, uniqueKey } from "./changes";
import { DEFAULT_CONSULTATION_FORM, DEFAULT_PATIENT_FORM } from "./default-forms";
import { renderDefaultFormsMigration } from "./default-forms-sql";
import { allFields, formSchemaV1, type FormDefinitionV1 } from "./schema";

const base: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [
    {
      key: "s1",
      title: "Constantes",
      fields: [
        { key: "a", type: FIELD_TYPE.SHORT_TEXT, label: "A", required: false },
        { key: "b", type: FIELD_TYPE.SELECT, label: "B", required: false, options: [{ key: "x", label: "X" }, { key: "y", label: "Y" }] },
      ],
    },
  ],
};

describe("formSchemaV1", () => {
  it("accepts the seeded forms", () => {
    expect(formSchemaV1.safeParse(DEFAULT_CONSULTATION_FORM).success).toBe(true);
    expect(formSchemaV1.safeParse(DEFAULT_PATIENT_FORM).success).toBe(true);
  });

  it("rejects duplicate keys across sections", () => {
    const duplicated = { ...base, sections: [...base.sections, { key: "s2", title: "Otra", fields: [base.sections[0].fields[0]] }] };
    expect(formSchemaV1.safeParse(duplicated).success).toBe(false);
  });

  it("rejects choice fields with fewer than two options, and options on other types", () => {
    const one = { ...base.sections[0].fields[1], options: [{ key: "x", label: "X" }] };
    expect(formSchemaV1.safeParse({ ...base, sections: [{ ...base.sections[0], fields: [one] }] }).success).toBe(false);
    const textWithOptions = { ...base.sections[0].fields[0], options: [{ key: "x", label: "X" }, { key: "y", label: "Y" }] };
    expect(formSchemaV1.safeParse({ ...base, sections: [{ ...base.sections[0], fields: [textWithOptions] }] }).success).toBe(false);
  });

  it("rejects an exclusive option on a single-choice field and bad keys", () => {
    const exclusive = { ...base.sections[0].fields[1], options: [{ key: "x", label: "X", exclusive: true }, { key: "y", label: "Y" }] };
    expect(formSchemaV1.safeParse({ ...base, sections: [{ ...base.sections[0], fields: [exclusive] }] }).success).toBe(false);
    const badKey = { ...base.sections[0].fields[0], key: "Mal Key" };
    expect(formSchemaV1.safeParse({ ...base, sections: [{ ...base.sections[0], fields: [badKey] }] }).success).toBe(false);
  });

  it("rejects unknown properties (strict)", () => {
    const extra = { ...base.sections[0].fields[0], color: "red" };
    expect(formSchemaV1.safeParse({ ...base, sections: [{ ...base.sections[0], fields: [extra] }] }).success).toBe(false);
  });
});

describe("diffDefinitions", () => {
  it("first version: everything is added", () => {
    const changes = diffDefinitions(null, base);
    expect(changes.filter((change) => change.kind === FORM_CHANGE_KIND.ADDED).map((change) => change.key)).toEqual(["a", "b"]);
    expect(summarizeChanges(changes)).toBe("2 preguntas nuevas, 1 cambio de sección");
  });

  it("detects added, retired, relabeled, required and reordered fields", () => {
    const next: FormDefinitionV1 = {
      schemaVersion: 1,
      sections: [
        {
          key: "s1",
          title: "Constantes",
          fields: [
            { ...base.sections[0].fields[1], label: "B nueva", required: true },
            { key: "c", type: FIELD_TYPE.DATE, label: "C", required: false },
          ],
        },
      ],
    };
    const changes = diffDefinitions(base, next);
    const byKind = (kind: string) => changes.filter((change) => change.kind === kind).map((change) => change.key);
    expect(byKind(FORM_CHANGE_KIND.ADDED)).toEqual(["c"]);
    expect(byKind(FORM_CHANGE_KIND.RETIRED)).toEqual(["a"]);
    expect(changes.find((change) => change.key === "b")?.details).toEqual(["pregunta", "ahora obligatoria"]);
    expect(summarizeChanges(changes)).toBe("1 pregunta nueva, 1 retirada, 1 modificada");

    const audit = changesForAudit(changes);
    expect(audit["Pregunta «B nueva»"].from).toContain("«B»");
    expect(audit["Pregunta «B nueva»"].to).toContain("obligatoria");
    expect(audit["Pregunta «A»"]).toEqual({ from: expect.stringContaining("«A»"), to: null });
  });

  it("reports a pure reorder", () => {
    const swapped = { ...base, sections: [{ ...base.sections[0], fields: [...base.sections[0].fields].reverse() }] };
    const changes = diffDefinitions(base, swapped);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: FORM_CHANGE_KIND.REORDERED, from: "A → B", to: "B → A" });
  });

  it("no changes", () => {
    expect(diffDefinitions(base, base)).toEqual([]);
    expect(summarizeChanges([])).toBe("Sin cambios");
  });
});

describe("keys", () => {
  it("slugifies Spanish labels", () => {
    expect(slugifyKey("Coloración de mucosas")).toBe("coloracion_de_mucosas");
    expect(slugifyKey("% de Deshidratación")).toBe("de_deshidratacion");
    expect(slugifyKey("1er control")).toBe("campo_1er_control");
    expect(slugifyKey("¿¿??")).toBe("campo");
  });

  it("uniqueKey appends a counter", () => {
    expect(uniqueKey("peso", new Set(["peso", "peso_2"]))).toBe("peso_3");
    expect(uniqueKey("peso", new Set())).toBe("peso");
  });
});

describe("seed migration", () => {
  it("matches default-forms.ts (regenerate with scripts/generate-default-forms-migration.mts)", () => {
    const file = path.join(process.cwd(), "prisma/migrations/20261204120100_seed_default_forms/migration.sql");
    expect(readFileSync(file, "utf8")).toBe(renderDefaultFormsMigration());
  });

  it("seeds the clinic's fields, allergies included", () => {
    expect(allFields(DEFAULT_PATIENT_FORM).map((field) => field.key)).toContain("alergias");
    const consultation = allFields(DEFAULT_CONSULTATION_FORM).map((field) => field.key);
    expect(consultation).toContain("examenes_consulta");
    // Fixed fields of the consultation, never configurable questions: mucosas, deshidratación and
    // the follow-up date (Consultation.mucousMembranes, dehydration, followUpDate).
    expect(consultation).not.toContain("coloracion_mucosas");
    expect(consultation).not.toContain("deshidratacion");
    expect(consultation).not.toContain("fecha_seguimiento");
    // No body-condition scale until the clinic gives one.
    expect(consultation).not.toContain("condicion_corporal");
  });
});
