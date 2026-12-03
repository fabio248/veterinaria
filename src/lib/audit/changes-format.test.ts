import { describe, expect, it } from "vitest";
import type { FieldDefinition } from "@/modules/forms/definition/schema";
import { formatChanges } from "./changes-format";

const pulse = { key: "pulso", type: "number", label: "Pulso femoral", unit: "lpm", required: false } as FieldDefinition;

describe("formatChanges", () => {
  it("words a row as the bitácora screen does", () => {
    const rows = formatChanges(
      {
        roleId: { from: "r1", to: "r2" },
        reasons: { from: [], to: ["CONSULTATION", "VACCINATION"] },
        active: { from: true, to: false },
        diagnosis: { from: null, to: null },
        "fieldValues.pulso": { from: null, to: 96 },
        formVersionId: { from: null, to: "v2" },
      },
      {
        roleNames: new Map([
          ["r1", "Administración"],
          ["r2", "Médico veterinario"],
        ]),
        entityType: "Consultation",
        captured: { before: null, after: new Map([["pulso", pulse]]) },
        forms: { fields: { CONSULTATION: new Map(), PATIENT: new Map() }, versions: new Map([["v2", { number: 2, name: "Consulta" }]]) },
      },
    );
    expect(rows).toEqual([
      { field: "roleId", label: "Rol", before: "Administración", after: "Médico veterinario" },
      { field: "reasons", label: "Motivos", before: "—", after: "Consulta, Vacunas" },
      { field: "active", label: "Activo", before: "Sí", after: "No" },
      // Redacted at write time (SOAP): no values stored, none shown.
      { field: "diagnosis", label: "Diagnóstico", before: "—", after: "—" },
      { field: "fieldValues.pulso", label: "Pulso femoral (formulario)", before: "—", after: "96 lpm" },
      { field: "formVersionId", label: "Versión del formulario", before: "—", after: "«Consulta», versión 2" },
    ]);
  });

  it("names an unknown configurable field by its key", () => {
    const [row] = formatChanges({ "fieldValues.viejo": { from: "a", to: "b" } }, { roleNames: new Map(), entityType: "Patient" });
    expect(row.label).toBe("Campo del formulario «viejo»");
  });
});
