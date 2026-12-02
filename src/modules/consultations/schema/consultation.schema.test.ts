import { describe, expect, it } from "vitest";
import { CONSULTATION_LIMITS } from "../constants";
import { EMPTY_CLOSING_SNAPSHOT } from "../closing";
import { ConsultationValidationError } from "../errors";
import {
  assertClosable,
  closeConsultationSchema,
  closingFieldErrors,
  createConsultationDraftSchema,
  decodeConsultationCursor,
  encodeConsultationCursor,
  listPatientConsultationsSchema,
  parseConsultationInput,
  pickConsultationChanges,
  updateConsultationDraftSchema,
  type ClosingSnapshot,
} from "./consultation.schema";

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CONSULTATION = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

/** Parses and returns the flattened errors (messages only). */
function errorsOf(schema: Parameters<typeof parseConsultationInput>[0], input: unknown) {
  try {
    parseConsultationInput(schema, input);
  } catch (error) {
    if (error instanceof ConsultationValidationError) return { fieldErrors: error.fieldErrors, formErrors: error.formErrors };
    throw error;
  }
  throw new Error("expected the input to be rejected");
}

const FORBIDDEN_KEYS = ["status", "closedAt", "deletedAt", "veterinarianId", "createdById", "updatedById", "version"];

describe("createConsultationDraftSchema", () => {
  it("accepts an empty draft (only the patient)", () => {
    expect(parseConsultationInput(createConsultationDraftSchema, { patientId: PATIENT })).toEqual({ patientId: PATIENT });
  });

  it("accepts a complete draft", () => {
    const parsed = parseConsultationInput(createConsultationDraftSchema, {
      patientId: PATIENT,
      attendedAt: "2026-01-10T09:30:00-06:00",
      chiefComplaint: "Vómito desde ayer",
      subjective: "Decaído",
      objective: "Abdomen sensible",
      diagnosis: "Gastritis (provisional)",
      plan: "Dieta blanda",
      weightKg: 4.2,
      temperatureC: 39.1,
      heartRateBpm: 120,
      respiratoryRateRpm: 30,
      capillaryRefillSec: 1.5,
      physicalExam: { digestivo: { status: "abnormal", notes: "Dolor a la palpación" }, piel_y_anexos: { status: "normal" } },
      extraData: { mucosas: "rosadas", deshidratacion: { porcentaje: "5-6" } },
    });
    expect(parsed.attendedAt).toEqual(new Date("2026-01-10T15:30:00.000Z"));
    expect(parsed.physicalExam?.digestivo).toEqual({ status: "abnormal", notes: "Dolor a la palpación" });
  });

  it("trims text and stores blank text as null", () => {
    const parsed = parseConsultationInput(createConsultationDraftSchema, {
      patientId: PATIENT,
      chiefComplaint: "  Cojera  ",
      subjective: "   ",
      plan: "",
    });
    expect(parsed).toMatchObject({ chiefComplaint: "Cojera", subjective: null, plan: null });
  });

  it.each(FORBIDDEN_KEYS)("rejects %s (set only by the service)", (key) => {
    const { formErrors } = errorsOf(createConsultationDraftSchema, { patientId: PATIENT, [key]: "x" });
    expect(formErrors).toEqual([`Campos no permitidos: ${key}.`]);
  });

  it("names service-owned fields and only counts other unknown keys", () => {
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, id: CONSULTATION, foo: 1 }).formErrors).toEqual([
      "Campos no permitidos: id; 1 campo desconocido.",
    ]);
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, a: 1, b: 2, status: "CLOSED" }).formErrors).toEqual([
      "Campos no permitidos: status; 2 campos desconocidos.",
    ]);
  });

  it("requires a valid patient id", () => {
    expect(errorsOf(createConsultationDraftSchema, {}).fieldErrors.patientId).toEqual(["El paciente no es un identificador válido."]);
    expect(errorsOf(createConsultationDraftSchema, { patientId: "123" }).fieldErrors.patientId).toBeDefined();
  });

  it("rejects input that isn't an object, in Spanish", () => {
    expect(errorsOf(createConsultationDraftSchema, "hola").formErrors).toEqual([
      "Los datos de la consulta no tienen el formato esperado.",
    ]);
  });
});

describe("attendedAt", () => {
  const parse = (attendedAt: unknown) => createConsultationDraftSchema.safeParse({ patientId: PATIENT, attendedAt });

  it("accepts ISO 8601 with offset or Z, and Date objects", () => {
    expect(parse("2026-01-10T09:30:00-06:00").data?.attendedAt).toEqual(new Date("2026-01-10T15:30:00Z"));
    expect(parse("2026-01-10T15:30:00Z").success).toBe(true);
    expect(parse(new Date("2026-01-10T15:30:00Z")).success).toBe(true);
  });

  it.each([["2026-01-10T09:30:00"], ["2026-01-10"], ["ayer"], [null], [new Date("invalid")], [1736523000000]])(
    "rejects %s",
    (value) => {
      const { fieldErrors } = errorsOf(createConsultationDraftSchema, { patientId: PATIENT, attendedAt: value });
      expect(fieldErrors.attendedAt).toEqual([
        "La fecha de atención debe ser una fecha y hora válida con zona horaria (ISO 8601).",
      ]);
    },
  );
});

describe("vital signs (type and sign only, no clinical ranges)", () => {
  const parse = (fields: Record<string, unknown>) => createConsultationDraftSchema.safeParse({ patientId: PATIENT, ...fields });

  it("accepts extreme but real patients", () => {
    expect(parse({ weightKg: 0.012, temperatureC: 43.5, heartRateBpm: 400, respiratoryRateRpm: 150 }).success).toBe(true); // hatchling / bird
    expect(parse({ weightKg: 950, heartRateBpm: 28, respiratoryRateRpm: 8, capillaryRefillSec: 6 }).success).toBe(true); // large animal
    expect(parse({ heartRateBpm: 0, respiratoryRateRpm: 0 }).success).toBe(true); // arrest is recordable
  });

  it("accepts null to clear a vital sign", () => {
    expect(parse({ weightKg: null, heartRateBpm: null }).data).toMatchObject({ weightKg: null, heartRateBpm: null });
  });

  it.each([
    ["weightKg", -1, "El peso no puede ser negativo."],
    ["temperatureC", -0.5, "La temperatura no puede ser negativa."],
    ["capillaryRefillSec", -2, "El tiempo de llenado capilar no puede ser negativo."],
    ["weightKg", "4.2", "El peso debe ser un número."],
    ["temperatureC", Number.POSITIVE_INFINITY, "La temperatura debe ser un número."],
    ["weightKg", Number.NaN, "El peso debe ser un número."],
    ["heartRateBpm", 120.5, "La frecuencia cardiaca debe ser un número entero."],
    ["respiratoryRateRpm", -3, "La frecuencia respiratoria no puede ser negativa."],
    ["heartRateBpm", -1, "La frecuencia cardiaca no puede ser negativa."],
    ["heartRateBpm", CONSULTATION_LIMITS.int4Max + 1, "La frecuencia cardiaca es demasiado grande."],
  ])("rejects %s = %s", (field, value, message) => {
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, [field]: value }).fieldErrors[field]).toEqual([message]);
  });
});

describe("text limits are technical, not clinical", () => {
  it("accepts long clinical notes", () => {
    const notes = "Nota clínica extensa. ".repeat(2_000); // ~44k characters
    expect(createConsultationDraftSchema.safeParse({ patientId: PATIENT, subjective: notes }).success).toBe(true);
  });

  it("rejects text over the cap with a Spanish message", () => {
    const { fieldErrors } = errorsOf(createConsultationDraftSchema, {
      patientId: PATIENT,
      chiefComplaint: "x".repeat(CONSULTATION_LIMITS.shortText + 1),
    });
    expect(fieldErrors.chiefComplaint).toEqual(["El motivo de consulta admite como máximo 2,000 caracteres."]);
  });

  it("rejects non-text values", () => {
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, plan: 3 }).fieldErrors.plan).toEqual([
      "El plan debe ser texto.",
    ]);
  });
});

describe("physicalExam (v1)", () => {
  const parse = (physicalExam: unknown) => createConsultationDraftSchema.safeParse({ patientId: PATIENT, physicalExam });

  it("accepts any system key with the three states, and null", () => {
    expect(
      parse({ ojos: { status: "not_evaluated" }, sistema_nuevo_2: { status: "normal", notes: null }, cardiovascular: { status: "abnormal", notes: "Soplo" } }).success,
    ).toBe(true);
    expect(parse(null).data?.physicalExam).toBeNull();
    expect(parse({}).success).toBe(true);
  });

  it.each([
    [{ ojos: { status: "regular" } }, /normal, abnormal o not_evaluated/],
    [{ ojos: {} }, /normal, abnormal o not_evaluated/],
    [{ ojos: { status: "normal", grade: 2 } }, /Campos no permitidos: 1 campo desconocido/],
    [{ "Piel y anexos": { status: "normal" } }, /minúsculas, números y guion bajo/],
    [{ ["s".repeat(65)]: { status: "normal" } }, /máximo 64 caracteres/],
    [["normal"], /objeto con un estado por sistema/],
    [{ ojos: { status: "normal", notes: 5 } }, /Las notas del sistema debe ser texto/],
  ])("rejects %j", (physicalExam, message) => {
    const result = parse(physicalExam);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error!.issues.map((issue) => issue.message))).toMatch(message);
  });

  it("caps the number of systems", () => {
    const exam = Object.fromEntries(
      Array.from({ length: CONSULTATION_LIMITS.physicalExamSystems + 1 }, (_, i) => [`s${i}`, { status: "normal" }]),
    );
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, physicalExam: exam }).fieldErrors.physicalExam).toEqual([
      "El examen físico admite como máximo 100 sistemas.",
    ]);
  });
});

describe("extraData", () => {
  const parse = (extraData: unknown) => createConsultationDraftSchema.safeParse({ patientId: PATIENT, extraData });

  it("accepts any JSON object and null", () => {
    expect(parse({ a: 1, b: [true, null, { c: "x" }] }).success).toBe(true);
    expect(parse(null).success).toBe(true);
  });

  it("rejects arrays, non-JSON values and oversized objects", () => {
    expect(parse([1, 2]).success).toBe(false);
    for (const value of [new Date(), undefined, () => 1, { nested: new Date() }, Number.NaN, new Map()]) {
      expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, extraData: { value } }).fieldErrors.extraData).toEqual([
        "Los datos clínicos adicionales solo admiten texto, números, verdadero/falso, null, listas y objetos.",
      ]);
    }
    expect(errorsOf(createConsultationDraftSchema, {
      patientId: PATIENT,
      extraData: { notes: "x".repeat(CONSULTATION_LIMITS.extraDataChars) },
    }).fieldErrors.extraData).toEqual(["Los datos clínicos adicionales son demasiado grandes."]);
  });

  const TOO_DEEP = "Los datos clínicos adicionales tienen demasiados niveles de anidación (máximo 32).";

  /** { n: { n: { … } } } with `levels` nested objects, built without recursion. */
  function nested(levels: number) {
    const root: Record<string, unknown> = {};
    let node = root;
    for (let i = 0; i < levels; i++) {
      const next: Record<string, unknown> = {};
      node.n = next;
      node = next;
    }
    node.leaf = "x";
    return root;
  }

  it("accepts nesting up to the depth limit", () => {
    expect(parse(nested(CONSULTATION_LIMITS.extraDataDepth - 1)).success).toBe(true);
  });

  it("rejects nesting beyond the depth limit", () => {
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, extraData: nested(CONSULTATION_LIMITS.extraDataDepth) }).fieldErrors.extraData).toEqual([TOO_DEEP]);
  });

  it("rejects extremely deep input without overflowing the stack", () => {
    const deep = nested(200_000);
    expect(() => parse(deep)).not.toThrow();
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, extraData: deep }).fieldErrors.extraData).toEqual([TOO_DEEP]);
  });

  it("rejects circular references without hanging", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, extraData: { value: circular } }).fieldErrors.extraData).toEqual([TOO_DEEP]);
    const array: unknown[] = [];
    array.push(array);
    expect(parse({ list: array }).success).toBe(false);
  });

  it("rejects shared-reference bombs and huge arrays by node budget", () => {
    // 30 levels of { a: x, b: x } would expand to 2^30 values when serialized.
    let shared: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 30; i++) shared = { a: shared, b: shared };
    expect(errorsOf(createConsultationDraftSchema, { patientId: PATIENT, extraData: shared }).fieldErrors.extraData).toEqual([
      "Los datos clínicos adicionales son demasiado grandes.",
    ]);
    expect(errorsOf(createConsultationDraftSchema, {
      patientId: PATIENT,
      extraData: { values: new Array(CONSULTATION_LIMITS.extraDataNodes).fill(0) },
    }).fieldErrors.extraData).toEqual(["Los datos clínicos adicionales son demasiado grandes."]);
  });
});

describe("updateConsultationDraftSchema", () => {
  const base = { id: CONSULTATION, expectedVersion: 3 };

  it("accepts a partial save", () => {
    expect(parseConsultationInput(updateConsultationDraftSchema, { ...base, weightKg: 5 })).toEqual({ ...base, weightKg: 5 });
  });

  it("keeps undefined (absent) and null distinct", () => {
    const parsed = parseConsultationInput(updateConsultationDraftSchema, { ...base, diagnosis: null });
    expect(parsed).toEqual({ ...base, diagnosis: null });
    expect("plan" in parsed).toBe(false);
  });

  it("requires expectedVersion as a positive integer", () => {
    expect(errorsOf(updateConsultationDraftSchema, { id: CONSULTATION, plan: "x" }).fieldErrors.expectedVersion).toEqual([
      "Indica la versión de la consulta que estás editando.",
    ]);
    expect(errorsOf(updateConsultationDraftSchema, { ...base, expectedVersion: 0, plan: "x" }).fieldErrors.expectedVersion).toEqual([
      "La versión de la consulta debe ser 1 o mayor.",
    ]);
    expect(errorsOf(updateConsultationDraftSchema, { ...base, expectedVersion: 1.5, plan: "x" }).fieldErrors.expectedVersion).toBeDefined();
    expect(errorsOf(updateConsultationDraftSchema, { ...base, expectedVersion: "3", plan: "x" }).fieldErrors.expectedVersion).toBeDefined();
  });

  it("requires the consultation id", () => {
    expect(errorsOf(updateConsultationDraftSchema, { expectedVersion: 1, plan: "x" }).fieldErrors.id).toEqual([
      "La consulta no es un identificador válido.",
    ]);
  });

  it("rejects an update without changes", () => {
    expect(errorsOf(updateConsultationDraftSchema, base).formErrors).toEqual(["No hay cambios para guardar."]);
  });

  it("allows changing attendedAt but never clearing it", () => {
    expect(updateConsultationDraftSchema.safeParse({ ...base, attendedAt: "2026-01-10T15:00:00Z" }).success).toBe(true);
    expect(errorsOf(updateConsultationDraftSchema, { ...base, attendedAt: null }).fieldErrors.attendedAt).toBeDefined();
  });

  it.each([...FORBIDDEN_KEYS, "patientId"])("rejects %s", (key) => {
    expect(errorsOf(updateConsultationDraftSchema, { ...base, plan: "x", [key]: "y" }).formErrors).toEqual([
      `Campos no permitidos: ${key}.`,
    ]);
  });
});

describe("closeConsultationSchema", () => {
  const base = { id: CONSULTATION, expectedVersion: 2 };

  it("accepts closing without changes, or with last changes", () => {
    expect(parseConsultationInput(closeConsultationSchema, base)).toEqual(base);
    expect(parseConsultationInput(closeConsultationSchema, { ...base, plan: "Control en 7 días" })).toEqual({
      ...base,
      plan: "Control en 7 días",
    });
  });

  it("requires expectedVersion", () => {
    expect(errorsOf(closeConsultationSchema, { id: CONSULTATION }).fieldErrors.expectedVersion).toBeDefined();
  });

  it.each([...FORBIDDEN_KEYS, "patientId"])("rejects %s", (key) => {
    expect(errorsOf(closeConsultationSchema, { ...base, [key]: "y" }).formErrors).toEqual([`Campos no permitidos: ${key}.`]);
  });
});

describe("pickConsultationChanges", () => {
  it("keeps sent fields (including null) and drops absent ones", () => {
    expect(pickConsultationChanges({ plan: null, diagnosis: "A", weightKg: undefined })).toEqual({ plan: null, diagnosis: "A" });
  });
});

describe("closing rule (merged draft + changes)", () => {
  const empty: ClosingSnapshot = EMPTY_CLOSING_SNAPSHOT;
  const complete: ClosingSnapshot = { ...empty, chiefComplaint: "Vómito", diagnosis: "Gastritis", plan: "Dieta" };

  it("passes when the stored draft is complete, with no vital signs", () => {
    expect(closingFieldErrors(complete, {})).toBeNull();
  });

  it("passes when the changes complete the draft", () => {
    expect(closingFieldErrors(empty, { chiefComplaint: "Vómito", diagnosis: "Provisional: gastritis", plan: "Dieta" })).toBeNull();
    expect(closingFieldErrors({ ...complete, plan: null }, { plan: "Dieta" })).toBeNull();
  });

  it("fails when a change clears a stored required field", () => {
    expect(closingFieldErrors(complete, { diagnosis: null })).toEqual({
      diagnosis: ["Escribe el diagnóstico para cerrar la consulta (puede ser provisional)."],
    });
  });

  it("treats blank stored values as missing", () => {
    expect(closingFieldErrors({ ...complete, chiefComplaint: "   " }, {})).toEqual({
      chiefComplaint: ["Escribe el motivo de consulta para cerrarla."],
    });
  });

  it("lists every missing field", () => {
    expect(Object.keys(closingFieldErrors(empty, { weightKg: 4 }) ?? {})).toEqual(["chiefComplaint", "diagnosis", "plan"]);
  });

  it("assertClosable throws a validation error without clinical values", () => {
    const stored = { ...EMPTY_CLOSING_SNAPSHOT, chiefComplaint: "Convulsiones recurrentes", plan: "Fenobarbital" };
    let thrown: unknown;
    try {
      assertClosable(stored, {});
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ConsultationValidationError);
    const error = thrown as ConsultationValidationError;
    expect(error.fieldErrors).toEqual({ diagnosis: ["Escribe el diagnóstico para cerrar la consulta (puede ser provisional)."] });
    expect(JSON.stringify({ ...error, message: error.message })).not.toMatch(/Convulsiones|Fenobarbital/);
  });
});

describe("closing rule by motivo", () => {
  const empty = EMPTY_CLOSING_SNAPSHOT;

  it("a vaccine visit needs the vaccines and the weight, not a diagnosis", () => {
    expect(Object.keys(closingFieldErrors({ ...empty, reasons: ["VACCINATION"] }, {}) ?? {})).toEqual(["vaccines", "weightKg"]);
    expect(closingFieldErrors({ ...empty, reasons: ["VACCINATION"], vaccines: "Quíntuple", weightKg: 4.2 }, {})).toBeNull();
  });

  it("a deworming visit needs the product and the weight", () => {
    expect(Object.keys(closingFieldErrors({ ...empty, reasons: ["DEWORMING"] }, {}) ?? {})).toEqual(["antiparasitic", "weightKg"]);
  });

  it("several motivos need everything each one needs", () => {
    expect(Object.keys(closingFieldErrors({ ...empty, reasons: ["CONSULTATION", "VACCINATION"] }, {}) ?? {}).sort()).toEqual(
      ["chiefComplaint", "diagnosis", "plan", "vaccines", "weightKg"].sort(),
    );
  });

  it("prequirúrgica also needs the main vital signs", () => {
    expect(Object.keys(closingFieldErrors({ ...empty, reasons: ["PRE_SURGICAL"] }, {}) ?? {})).toEqual(
      expect.arrayContaining(["weightKg", "temperatureC", "heartRateBpm", "respiratoryRateRpm"]),
    );
  });

  it("uses the motivos sent in the same request over the stored ones", () => {
    const stored = { ...empty, chiefComplaint: "Vacuna", vaccines: "Antirrábica", weightKg: 5 };
    expect(closingFieldErrors(stored, { reasons: ["VACCINATION"] })).toBeNull();
    expect(Object.keys(closingFieldErrors({ ...stored, reasons: ["VACCINATION"] }, { reasons: [] }) ?? {})).toEqual(["diagnosis", "plan"]);
  });

  it("no motivos = the consultation rule (older consultations)", () => {
    expect(Object.keys(closingFieldErrors(empty, {}) ?? {})).toEqual(["chiefComplaint", "diagnosis", "plan"]);
  });
});

describe("motivos and follow-up input", () => {
  it("accepts known motivos once each, and a calendar date", () => {
    const parsed = createConsultationDraftSchema.parse({
      patientId: PATIENT,
      reasons: ["VACCINATION", "DEWORMING", "VACCINATION"],
      followUpDate: "2027-01-15",
    });
    expect(parsed.reasons).toEqual(["VACCINATION", "DEWORMING"]);
    expect(parsed.followUpDate).toEqual(new Date("2027-01-15T00:00:00.000Z"));
  });

  it("rejects an unknown motivo and a malformed date", () => {
    expect(createConsultationDraftSchema.safeParse({ patientId: PATIENT, reasons: ["NAP"] }).success).toBe(false);
    expect(createConsultationDraftSchema.safeParse({ patientId: PATIENT, followUpDate: "15/01/2027" }).success).toBe(false);
  });
});

describe("history pagination", () => {
  const OTHER_PATIENT = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const cursor = { attendedAt: new Date("2026-01-10T15:30:00.000Z"), id: CONSULTATION };
  const allStatuses = { patientId: PATIENT, status: null };
  const FOREIGN = "El cursor de paginación corresponde a otro historial o filtro. Vuelve a la primera página.";

  /** base64url of an arbitrary payload, to forge malformed cursors. */
  const forge = (payload: unknown) => btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const valid = { v: 1, attendedAt: "2026-01-10T15:30:00.000Z", id: CONSULTATION, patientId: PATIENT, status: null };

  it("round-trips an opaque base64url cursor with its scope", () => {
    const token = encodeConsultationCursor(cursor, { patientId: PATIENT, status: "DRAFT" });
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeConsultationCursor(token)).toEqual({ ...cursor, patientId: PATIENT, status: "DRAFT" });
  });

  it("is opaque but not secret: it decodes to position and scope only, no clinical data", () => {
    const payload = JSON.parse(atob(encodeConsultationCursor(cursor, allStatuses).replace(/-/g, "+").replace(/_/g, "/")));
    expect(Object.keys(payload).sort()).toEqual(["attendedAt", "id", "patientId", "status", "v"]);
  });

  it.each([
    ["not base64url", "abc$%"],
    ["not JSON", btoa("hola").replace(/=+$/, "")],
    ["missing scope", forge({ v: 1, attendedAt: valid.attendedAt, id: CONSULTATION })],
    ["extra key", forge({ ...valid, x: 1 })],
    ["unknown version", forge({ ...valid, v: 2 })],
    ["bad id", forge({ ...valid, id: "1" })],
    ["bad patient", forge({ ...valid, patientId: "1" })],
    ["bad status", forge({ ...valid, status: "OPEN" })],
    ["bad date", forge({ ...valid, attendedAt: "ayer" })],
    ["too long", "A".repeat(513)],
  ])("rejects a cursor that is %s", (_label, token) => {
    expect(decodeConsultationCursor(token)).toBeNull();
    expect(errorsOf(listPatientConsultationsSchema, { patientId: PATIENT, cursor: token }).fieldErrors.cursor).toEqual([
      "El cursor de paginación no es válido.",
    ]);
  });

  it("defaults the page size and returns the bare position", () => {
    expect(parseConsultationInput(listPatientConsultationsSchema, { patientId: PATIENT })).toEqual({ patientId: PATIENT, limit: 20 });
    expect(
      parseConsultationInput(listPatientConsultationsSchema, {
        patientId: PATIENT,
        cursor: encodeConsultationCursor(cursor, { patientId: PATIENT, status: "CLOSED" }),
        limit: 50,
        status: "CLOSED",
      }),
    ).toEqual({ patientId: PATIENT, cursor, limit: 50, status: "CLOSED" });
  });

  it.each([
    ["another patient", { patientId: OTHER_PATIENT, status: null }, {}],
    ["a status filter, used without one", { patientId: PATIENT, status: "DRAFT" }, {}],
    ["no filter, used with one", allStatuses, { status: "CLOSED" }],
    ["another status filter", { patientId: PATIENT, status: "DRAFT" }, { status: "CLOSED" }],
  ] as const)("rejects a cursor from %s", (_label, scope, filters) => {
    const token = encodeConsultationCursor(cursor, scope);
    expect(errorsOf(listPatientConsultationsSchema, { patientId: PATIENT, cursor: token, ...filters }).fieldErrors.cursor).toEqual([
      FOREIGN,
    ]);
  });

  it.each([
    [{ limit: 0 }, "limit"],
    [{ limit: 51 }, "limit"],
    [{ limit: 2.5 }, "limit"],
    [{ limit: "20" }, "limit"],
    [{ status: "OPEN" }, "status"],
  ])("rejects %j", (extra, field) => {
    expect(errorsOf(listPatientConsultationsSchema, { patientId: PATIENT, ...extra }).fieldErrors[field]).toBeDefined();
  });

  it("rejects unknown filters", () => {
    expect(errorsOf(listPatientConsultationsSchema, { patientId: PATIENT, includeDeleted: true }).formErrors).toEqual([
      "Campos no permitidos: 1 campo desconocido.",
    ]);
  });
});

describe("validation errors never echo submitted data (sweep)", () => {
  const MARK = "MARCA_CLINICA_7f3a";
  const long = (max: number) => `${MARK} `.repeat(Math.ceil((max + 1) / (MARK.length + 1)));
  const fields = ["chiefComplaint", "subjective", "objective", "diagnosis", "plan"];

  const inputs: [string, Parameters<typeof parseConsultationInput>[0], unknown][] = [
    ["create: wrong types", createConsultationDraftSchema, Object.fromEntries([["patientId", MARK], ...["weightKg", "temperatureC", "heartRateBpm", "respiratoryRateRpm", "capillaryRefillSec", "attendedAt"].map((f) => [f, MARK])])],
    ["create: oversized text", createConsultationDraftSchema, { patientId: PATIENT, ...Object.fromEntries(fields.map((f) => [f, long(CONSULTATION_LIMITS.longText)])) }],
    ["create: unknown keys", createConsultationDraftSchema, { patientId: PATIENT, [MARK]: MARK, [`${MARK} con espacios`]: 1 }],
    ["create: physical exam", createConsultationDraftSchema, { patientId: PATIENT, physicalExam: { [MARK]: { status: MARK, notes: long(CONSULTATION_LIMITS.longText), [MARK]: 1 } } }],
    ["create: extra data", createConsultationDraftSchema, { patientId: PATIENT, extraData: { a: MARK, b: new Date(), c: { [MARK]: () => MARK } } }],
    ["update", updateConsultationDraftSchema, { id: MARK, expectedVersion: MARK, diagnosis: 7, [MARK]: MARK }],
    ["list", listPatientConsultationsSchema, { patientId: MARK, cursor: MARK, limit: MARK, status: MARK, [MARK]: 1 }],
    ["list: forged cursor", listPatientConsultationsSchema, { patientId: PATIENT, cursor: btoa(JSON.stringify({ v: 1, note: MARK })) }],
  ];

  it.each(inputs)("%s", (_label, schema, input) => {
    const { fieldErrors, formErrors } = errorsOf(schema, input);
    expect(Object.keys(fieldErrors).length + formErrors.length).toBeGreaterThan(0);
    expect(JSON.stringify({ fieldErrors, formErrors })).not.toContain("MARCA");
  });
});

describe("validation errors never echo clinical values", () => {
  it("keeps submitted text out of the error", () => {
    const secret = "Diagnóstico confidencial: neoplasia";
    let thrown: unknown;
    try {
      parseConsultationInput(updateConsultationDraftSchema, {
        id: CONSULTATION,
        expectedVersion: 1,
        diagnosis: secret.repeat(5_000),
        weightKg: secret,
        [secret]: secret,
      });
    } catch (error) {
      thrown = error;
    }
    const error = thrown as ConsultationValidationError;
    expect(error).toBeInstanceOf(ConsultationValidationError);
    expect(error.formErrors).toEqual(["Campos no permitidos: 1 campo desconocido."]);
    const serialized = JSON.stringify({ fieldErrors: error.fieldErrors, formErrors: error.formErrors, message: error.message });
    expect(serialized).not.toMatch(/neoplasia|confidencial/);
  });
});

describe("mucosas and dehydration input", () => {
  it("accepts a known value or null, and rejects anything else", () => {
    expect(createConsultationDraftSchema.parse({ patientId: PATIENT, mucousMembranes: "PALE_PINK", dehydration: null })).toMatchObject({
      mucousMembranes: "PALE_PINK",
      dehydration: null,
    });
    expect(createConsultationDraftSchema.safeParse({ patientId: PATIENT, mucousMembranes: "Rosadas" }).success).toBe(false);
    expect(createConsultationDraftSchema.safeParse({ patientId: PATIENT, dehydration: "6" }).success).toBe(false);
  });
});
