import { describe, expect, it } from "vitest";
import { consultationDetail } from "@/modules/consultations/ui/test-fixtures";
import { CONSULTATION_FORM, FIXTURE_PATIENT, fullConsultation, PATIENT_FORM } from "../test-fixtures";
import { toConsultationView } from "./consultation-view";
import { toPatientView, toProfileView } from "./patient-view";

const value = (items: { label: string; value: string | null }[], label: string) => items.find((item) => item.label === label)?.value;

describe("toPatientView", () => {
  it("shows what the expediente screen shows, with the phone masked", () => {
    const view = toPatientView(FIXTURE_PATIENT, "2026-12-03");
    expect(view.description).toBe("Canino · Labrador");
    expect(value(view.facts, "Edad")).toBe("3 años");
    expect(value(view.facts, "Sexo")).toBe("Macho");
    expect(value(view.owner, "Nombre")).toBe("Ana María Pérez");
    expect(value(view.owner, "Teléfono")).toBe("••••-4567");
    expect(JSON.stringify(view)).not.toContain("71234567");
  });

  it("leaves unknown sex, breed and birth date as not recorded, and marks an estimated date", () => {
    const view = toPatientView({ ...FIXTURE_PATIENT, sex: "UNKNOWN", breed: null, birthDate: null, owner: { ...FIXTURE_PATIENT.owner, phone: null } }, "2026-12-03");
    expect(value(view.facts, "Sexo")).toBeNull();
    expect(value(view.facts, "Raza")).toBeNull();
    expect(value(view.facts, "Edad")).toBeNull();
    expect(value(view.owner, "Teléfono")).toBeNull();
    const estimated = toPatientView({ ...FIXTURE_PATIENT, birthDateEstimated: true }, "2026-12-03");
    expect(value(estimated.facts, "Edad")).toBe("~3 años");
    expect(value(estimated.facts, "Fecha de nacimiento")).toBe("10 de mayo de 2023 (estimada)");
  });
});

describe("toProfileView", () => {
  it("reads every question with its captured label, and keeps retired fields", () => {
    const view = toProfileView({
      definition: PATIENT_FORM,
      values: { alergias: "Penicilina", requiere_bozal: false, viejo: "x" },
      retired: new Map([["viejo", { key: "viejo", type: "short_text", label: "Campo viejo", required: false } as never]]),
    });
    expect(view.sections.map((section) => section.title)).toEqual(["Datos del paciente", "Comportamiento y manejo"]);
    expect(view.sections[0].items).toEqual([
      { label: "Alergias", value: "Penicilina" },
      { label: "Color", value: null },
    ]);
    expect(view.sections[1].items).toContainEqual({ label: "Requiere bozal", value: "No" });
    expect(view.retired).toEqual([{ label: "Campo viejo", value: "x" }]);
  });
});

describe("toConsultationView", () => {
  it("prints the blocks of the detail screen with units and labels", () => {
    const view = fullConsultation(1);
    expect(view.statusLabel).toBe("Cerrada");
    expect(view.closed).toBe(true);
    expect(value(view.facts, "Motivo de la visita")).toBe("Consulta, Vacunas");
    expect(value(view.vitals, "Peso")).toBe("4.2 kg");
    expect(value(view.vitals, "Temperatura")).toBe("38.5 °C");
    expect(value(view.vitals, "Mucosas")).toBe("Rosadas");
    expect(value(view.preventive ?? [], "Próximo control o próxima dosis")).toBe("7 de diciembre de 2026");
    expect(value(view.soap, "A — Diagnóstico")).toBe("Esguince leve (presuntivo).");
    expect(view.exam.meta).toBe("3 de 11 sistemas registrados");
    expect(view.exam.entries.find((entry) => entry.abnormal)).toMatchObject({ label: "Musculoesquelético", status: "Anormal" });
    expect(view.fields?.sections[0]).toEqual({ title: "Resultado", items: [{ label: "Pulso femoral", value: "96 lpm" }] });
  });

  it("hides empty optional blocks, as the screen does", () => {
    const view = toConsultationView(consultationDetail(), { definition: CONSULTATION_FORM, values: {}, retired: new Map() });
    expect(view.preventive).toBeNull();
    expect(view.fields).toBeNull();
    expect(view.legacy).toBeNull();
    expect(view.exam.entries).toEqual([]);
    expect(value(view.facts, "Motivo de la visita")).toBeNull();
    expect(view.statusLabel).toBe("Borrador");
  });

  it("never drops legacy extraData", () => {
    const view = toConsultationView(consultationDetail({ extraData: { nota: "antigua", otra: { a: 1 } } }), null);
    expect(view.legacy).toEqual([
      { label: "nota", value: "antigua" },
      { label: "otra", value: '{"a":1}' },
    ]);
  });
});
