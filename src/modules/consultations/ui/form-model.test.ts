import { describe, expect, it } from "vitest";
import { normalizeVitalSigns } from "../input/normalize-vitals";
import { closeConsultationSchema, createConsultationDraftSchema, updateConsultationDraftSchema } from "../schema/consultation.schema";
import { PHYSICAL_EXAM_SYSTEMS } from "./clinical-catalog";
import {
  baselineAfterSave,
  baselineFromDetail,
  buildCloseInput,
  buildCreateInput,
  buildPhysicalExam,
  buildUpdateInput,
  emptyBaseline,
  emptyFormValues,
  formChanges,
  hasPendingChanges,
  type ConsultationFormValues,
} from "./form-model";
import { consultationDetail, FIXTURE_CONSULTATION, FIXTURE_PATIENT } from "./test-fixtures";

function edit(values: ConsultationFormValues, change: (draft: ConsultationFormValues) => void): ConsultationFormValues {
  const copy = structuredClone(values);
  change(copy);
  return copy;
}

describe("catalog", () => {
  it("has the 11 agreed systems with keys valid for the schema", () => {
    expect(PHYSICAL_EXAM_SYSTEMS.map((s) => s.key)).toEqual([
      "piel_y_anexos",
      "ojos",
      "oidos",
      "cavidad_oral_y_dientes",
      "linfonodos",
      "cardiovascular",
      "respiratorio",
      "digestivo_abdomen",
      "urogenital",
      "musculoesqueletico",
      "nervioso",
    ]);
    const exam = Object.fromEntries(PHYSICAL_EXAM_SYSTEMS.map((s) => [s.key, { status: "normal" }]));
    expect(updateConsultationDraftSchema.safeParse({ id: FIXTURE_CONSULTATION, expectedVersion: 1, physicalExam: exam }).success).toBe(true);
  });
});

describe("baselineFromDetail", () => {
  it("loads text, vital signs as text and exam entries; null becomes empty text / sin registrar", () => {
    const { values } = baselineFromDetail(
      consultationDetail({ physicalExam: { ojos: { status: "abnormal", notes: "Secreción" }, oidos: { status: "normal" } } }),
    );
    expect(values.text).toEqual({ chiefComplaint: "Cojera", subjective: "Desde ayer", objective: "", diagnosis: "", plan: "", vaccines: "", antiparasitic: "" });
    expect(values.reasons).toEqual([]);
    expect(values.followUpDate).toBe("");
    expect(values.vitals).toEqual({ weightKg: "4.2", temperatureC: "38.5", heartRateBpm: "120", respiratoryRateRpm: "", capillaryRefillSec: "" });
    expect(values.exam.ojos).toEqual({ status: "abnormal", notes: "Secreción" });
    expect(values.exam.oidos).toEqual({ status: "normal", notes: "" });
    expect(values.exam.nervioso).toEqual({ status: null, notes: "" });
  });

  it("starts with no pending changes", () => {
    const baseline = baselineFromDetail(consultationDetail({ physicalExam: { ojos: { status: "normal" } } }));
    expect(formChanges(baseline.values, baseline)).toEqual({});
    expect(hasPendingChanges(baseline.values, baseline)).toBe(false);
  });
});

describe("formChanges: absent vs null", () => {
  const baseline = baselineFromDetail(consultationDetail());

  it("sends only what changed; untouched fields are absent", () => {
    const values = edit(baseline.values, (v) => {
      v.text.plan = "Control en 7 días";
    });
    expect(formChanges(values, baseline)).toEqual({ plan: "Control en 7 días" });
  });

  it("sends null for an emptied field (clear) and never for an untouched empty one", () => {
    const values = edit(baseline.values, (v) => {
      v.text.subjective = "";
      v.vitals.weightKg = "  ";
    });
    expect(formChanges(values, baseline)).toEqual({ subjective: null, weightKg: null });
    expect(formChanges(values, baseline)).not.toHaveProperty("objective");
  });

  it("keeps vital signs as typed (comma, dot, incomplete) for the server to read", () => {
    const values = edit(baseline.values, (v) => {
      v.vitals.weightKg = "4,25";
      v.vitals.temperatureC = "39.1";
      v.vitals.respiratoryRateRpm = ",";
    });
    expect(formChanges(values, baseline)).toEqual({ weightKg: "4,25", temperatureC: "39.1", respiratoryRateRpm: "," });
  });

  it("treats typing back the stored value as no change", () => {
    const values = edit(baseline.values, (v) => {
      v.text.plan = "x";
    });
    const back = edit(values, (v) => {
      v.text.plan = "";
    });
    expect(formChanges(back, baseline)).toEqual({});
  });
});

describe("physical exam payload", () => {
  it("is null when nothing is recorded, and absent from changes when unchanged", () => {
    expect(buildPhysicalExam(emptyFormValues(), emptyBaseline())).toBeNull();
    expect(formChanges(emptyFormValues(), emptyBaseline())).not.toHaveProperty("physicalExam");
  });

  it("sends { status } and { status, notes } entries; sin registrar leaves the system out", () => {
    const values = edit(emptyFormValues(), (v) => {
      v.exam.ojos = { status: "normal", notes: "" };
      v.exam.oidos = { status: "abnormal", notes: "  Otitis externa  " };
      v.exam.nervioso = { status: "not_evaluated", notes: "Paciente agresivo" };
      v.exam.cardiovascular = { status: null, notes: "texto olvidado" };
    });
    expect(formChanges(values, emptyBaseline()).physicalExam).toEqual({
      ojos: { status: "normal" },
      oidos: { status: "abnormal", notes: "Otitis externa" },
      nervioso: { status: "not_evaluated", notes: "Paciente agresivo" },
    });
  });

  it("keeps observations in the form when switching to Normal, but doesn't send them", () => {
    const baseline = baselineFromDetail(consultationDetail({ physicalExam: { oidos: { status: "abnormal", notes: "Otitis" } } }));
    const values = edit(baseline.values, (v) => {
      v.exam.oidos.status = "normal";
    });
    expect(values.exam.oidos.notes).toBe("Otitis");
    expect(formChanges(values, baseline).physicalExam).toEqual({ oidos: { status: "normal" } });

    const back = edit(values, (v) => {
      v.exam.oidos.status = "abnormal";
    });
    expect(formChanges(back, baseline)).toEqual({});
  });

  it("drops the whole system when it goes back to sin registrar (clearing the exam if it was the last one)", () => {
    const baseline = baselineFromDetail(consultationDetail({ physicalExam: { ojos: { status: "normal" } } }));
    const values = edit(baseline.values, (v) => {
      v.exam.ojos.status = null;
    });
    expect(formChanges(values, baseline)).toEqual({ physicalExam: null });
  });

  it("resends untouched stored entries verbatim, including observations under Normal and unknown systems", () => {
    const stored = {
      ojos: { status: "normal", notes: "Guardada por otra vía" },
      sistema_antiguo: { status: "abnormal", notes: "Fuera del catálogo" },
      oidos: { status: "abnormal", notes: "Otitis" },
    };
    const baseline = baselineFromDetail(consultationDetail({ physicalExam: stored }));
    const values = edit(baseline.values, (v) => {
      v.exam.cardiovascular = { status: "normal", notes: "" };
    });
    expect(formChanges(values, baseline).physicalExam).toEqual({ ...stored, cardiovascular: { status: "normal" } });
  });
});

describe("action payloads", () => {
  it("create: the patient plus the filled fields only, accepted by the schema", () => {
    const values = edit(emptyFormValues(), (v) => {
      v.text.chiefComplaint = "Vómito";
      v.vitals.weightKg = "4,2";
    });
    const input = buildCreateInput(FIXTURE_PATIENT, values);
    expect(input).toEqual({ patientId: FIXTURE_PATIENT, chiefComplaint: "Vómito", weightKg: "4,2" });
    expect(createConsultationDraftSchema.parse(normalizeVitalSigns(input))).toMatchObject({ weightKg: 4.2 });
  });

  it("create with an empty form is just the patient (an empty draft)", () => {
    expect(buildCreateInput(FIXTURE_PATIENT, emptyFormValues())).toEqual({ patientId: FIXTURE_PATIENT });
  });

  it("update: id, expectedVersion and the changes; never identity or bookkeeping fields", () => {
    const baseline = baselineFromDetail(consultationDetail());
    const values = edit(baseline.values, (v) => {
      v.text.diagnosis = "Gastritis";
      v.text.subjective = "";
    });
    const input = buildUpdateInput(FIXTURE_CONSULTATION, 3, values, baseline);
    expect(input).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 3, diagnosis: "Gastritis", subjective: null });
    for (const key of ["patientId", "veterinarianId", "createdById", "updatedById", "status", "closedAt", "attendedAt", "extraData", "version"]) {
      expect(input).not.toHaveProperty(key);
    }
    expect(updateConsultationDraftSchema.safeParse(normalizeVitalSigns(input)).success).toBe(true);
  });

  it("close: same shape as update and may carry no changes", () => {
    const baseline = baselineFromDetail(consultationDetail());
    expect(buildCloseInput(FIXTURE_CONSULTATION, 3, baseline.values, baseline)).toEqual({ id: FIXTURE_CONSULTATION, expectedVersion: 3 });
    expect(closeConsultationSchema.safeParse(buildCloseInput(FIXTURE_CONSULTATION, 3, baseline.values, baseline)).success).toBe(true);
  });

  it("an incomplete vital sign reaches the schema as text and gets its message (nothing is cleared)", () => {
    const values = edit(emptyFormValues(), (v) => {
      v.vitals.temperatureC = ".";
    });
    const result = createConsultationDraftSchema.safeParse(normalizeVitalSigns(buildCreateInput(FIXTURE_PATIENT, values)));
    expect(result.success).toBe(false);
    expect(values.vitals.temperatureC).toBe(".");
  });
});

describe("baselineAfterSave", () => {
  it("T8 (AUD-02): keeps values and storedExam apart: retained text stays in values, never in storedExam", () => {
    const baseline = baselineFromDetail(consultationDetail({ physicalExam: { oidos: { status: "abnormal", notes: "Otitis" } } }));
    const submitted = edit(baseline.values, (v) => {
      v.exam.oidos.status = "normal"; // text retained locally
    });
    const saved = baselineAfterSave(submitted, baseline);
    expect(saved.values.exam.oidos).toEqual({ status: "normal", notes: "Otitis" });
    expect(saved.storedExam).toEqual({ oidos: { status: "normal" } });
  });

  it("makes the submitted values the new baseline, so later edits are the only pending changes", () => {
    const baseline = baselineFromDetail(consultationDetail());
    const submitted = edit(baseline.values, (v) => {
      v.text.plan = "Plan A";
      v.exam.ojos = { status: "abnormal", notes: "Secreción" };
    });
    const saved = baselineAfterSave(submitted, baseline);
    expect(formChanges(submitted, saved)).toEqual({});
    expect(saved.storedExam).toEqual({ ojos: { status: "abnormal", notes: "Secreción" } });

    const later = edit(submitted, (v) => {
      v.text.plan = "Plan B";
    });
    expect(formChanges(later, saved)).toEqual({ plan: "Plan B" });
  });
});

describe("motivos and follow-up", () => {
  it("prefilled motivos are the baseline (nothing pending) but a create sends them", () => {
    const baseline = emptyBaseline(["VACCINATION"]);
    expect(formChanges(baseline.values, baseline)).toEqual({});
    expect(buildCreateInput("p", baseline.values)).toEqual({ patientId: "p", reasons: ["VACCINATION"] });
  });

  it("sends the motivos and the follow-up date only when they change; an emptied date is null", () => {
    const baseline = baselineFromDetail(consultationDetail({ reasons: ["DEWORMING"], followUpDate: new Date("2027-01-15T00:00:00.000Z") }));
    expect(baseline.values.followUpDate).toBe("2027-01-15");
    const values = { ...baseline.values, reasons: ["DEWORMING", "VACCINATION"] as typeof baseline.values.reasons, followUpDate: "" };
    expect(formChanges(values, baseline)).toEqual({ reasons: ["DEWORMING", "VACCINATION"], followUpDate: null });
  });
});

describe("mucosas and dehydration", () => {
  it("loads them, and sends a change or a clear (null) only when they differ", () => {
    const baseline = baselineFromDetail(consultationDetail({ mucousMembranes: "PINK", dehydration: "UNDER_5" }));
    expect(baseline.values.mucousMembranes).toBe("PINK");
    expect(formChanges(baseline.values, baseline)).toEqual({});
    const values = { ...baseline.values, mucousMembranes: "ICTERIC" as const, dehydration: null };
    expect(formChanges(values, baseline)).toEqual({ mucousMembranes: "ICTERIC", dehydration: null });
  });
});
