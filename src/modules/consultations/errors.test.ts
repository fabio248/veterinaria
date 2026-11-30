import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AuditedRecordDeactivatedError, AuditedRecordNotFoundError, StaleVersionError } from "@/lib/audit/errors";
import {
  CONSULTATION_ERROR_CODE,
  CONSULTATION_ERROR_HTTP_STATUS,
  CONSULTATION_ERROR_MESSAGES,
  ConsultationClosedError,
  ConsultationDeactivatedError,
  ConsultationNotFoundError,
  ConsultationPatientInactiveError,
  ConsultationPatientNotFoundError,
  ConsultationStaleVersionError,
  ConsultationValidationError,
  fromAuditError,
  isConsultationError,
} from "./errors";

const ID = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";

describe("error codes", () => {
  it("map every code to an HTTP status and a Spanish message", () => {
    for (const code of Object.values(CONSULTATION_ERROR_CODE)) {
      expect(CONSULTATION_ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(CONSULTATION_ERROR_MESSAGES[code]).toMatch(/[a-záéíóúñ]/i);
    }
  });

  it("use the agreed HTTP statuses", () => {
    expect(CONSULTATION_ERROR_HTTP_STATUS).toEqual({
      FORBIDDEN: 403,
      INVALID_INPUT: 400,
      PATIENT_NOT_FOUND: 404,
      PATIENT_INACTIVE: 409,
      NOT_FOUND: 404,
      DEACTIVATED: 409,
      CLOSED: 409,
      STALE_VERSION: 409,
      VISIT_NOT_FOUND: 404,
      VISIT_TAKEN: 409,
    });
  });
});

describe("domain errors", () => {
  it.each([
    [new ConsultationPatientNotFoundError(ID), "PATIENT_NOT_FOUND", 404, { patientId: ID }],
    [new ConsultationPatientInactiveError(ID), "PATIENT_INACTIVE", 409, { patientId: ID }],
    [new ConsultationNotFoundError(ID), "NOT_FOUND", 404, { consultationId: ID }],
    [new ConsultationDeactivatedError(ID), "DEACTIVATED", 409, { consultationId: ID }],
    [new ConsultationClosedError(ID), "CLOSED", 409, { consultationId: ID }],
    [new ConsultationStaleVersionError(ID, 2, 3), "STALE_VERSION", 409, { consultationId: ID, expectedVersion: 2, currentVersion: 3 }],
  ] as const)("%s carries code, status, safe message and ids as properties", (error, code, status, props) => {
    expect(error.code).toBe(code);
    expect(error.httpStatus).toBe(status);
    expect(error.message).toBe(CONSULTATION_ERROR_MESSAGES[code]);
    expect(error.message).not.toContain(ID);
    expect(error).toMatchObject(props);
    expect(isConsultationError(error)).toBe(true);
    expect(error).toBeInstanceOf(Error);
  });

  it("isConsultationError is false for anything else", () => {
    expect(isConsultationError(new Error("x"))).toBe(false);
    expect(isConsultationError(null)).toBe(false);
  });
});

describe("ConsultationValidationError", () => {
  it("is INVALID_INPUT / 400 with field and form messages", () => {
    const error = new ConsultationValidationError({ plan: ["Escribe el plan."] }, ["No hay cambios para guardar."]);
    expect(error).toMatchObject({ code: "INVALID_INPUT", httpStatus: 400, message: "Revisa los campos marcados." });
    expect(error.fieldErrors).toEqual({ plan: ["Escribe el plan."] });
    expect(error.formErrors).toEqual(["No hay cambios para guardar."]);
  });

  it("fromZod keeps messages only, never the submitted values", () => {
    const schema = z.strictObject({ diagnosis: z.number({ error: "El diagnóstico debe ser un número." }) });
    const result = schema.safeParse({ diagnosis: "Neoplasia mamaria", extra: "dato sensible" });
    const error = ConsultationValidationError.fromZod(result.error!);
    expect(error.fieldErrors).toEqual({ diagnosis: ["El diagnóstico debe ser un número."] });
    expect(JSON.stringify({ ...error, message: error.message })).not.toMatch(/Neoplasia|dato sensible/);
  });
});

describe("fromAuditError", () => {
  it("translates the audited helpers' errors", () => {
    const stale = fromAuditError(new StaleVersionError("Consultation", ID, 1, 4));
    expect(stale).toBeInstanceOf(ConsultationStaleVersionError);
    expect(stale).toMatchObject({ consultationId: ID, expectedVersion: 1, currentVersion: 4 });

    expect(fromAuditError(new AuditedRecordNotFoundError("Consultation", ID))).toBeInstanceOf(ConsultationNotFoundError);
    expect(fromAuditError(new AuditedRecordDeactivatedError("Consultation", ID))).toBeInstanceOf(
      ConsultationDeactivatedError,
    );
  });

  it("returns any other error unchanged", () => {
    const other = new Error("database down");
    expect(fromAuditError(other)).toBe(other);
  });
});
