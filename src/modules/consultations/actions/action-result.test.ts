import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => null }));

const { Prisma } = await import("@/generated/prisma/client");
const { ForbiddenError } = await import("@/lib/auth/authorize");
const errors = await import("../errors");
const { describeUnexpectedError, toActionFailure, unexpectedFailure, UNEXPECTED_ERROR_MESSAGE } = await import("./action-result");

const ID = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

describe("toActionFailure", () => {
  it("maps a missing permission to FORBIDDEN with the domain message (not the permission key)", () => {
    const failure = toActionFailure(new ForbiddenError("consultations:write"));
    expect(failure).toEqual({ ok: false, code: "FORBIDDEN", message: errors.CONSULTATION_ERROR_MESSAGES.FORBIDDEN });
    expect(JSON.stringify(failure)).not.toContain("consultations:write");
  });

  it("returns field and form errors for INVALID_INPUT, never the values", () => {
    const failure = toActionFailure(
      new errors.ConsultationValidationError({ plan: ["Escribe el plan."] }, ["Campos no permitidos: veterinarianId."]),
    );
    expect(failure).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: errors.CONSULTATION_ERROR_MESSAGES.INVALID_INPUT,
      fieldErrors: { plan: ["Escribe el plan."] },
      formErrors: ["Campos no permitidos: veterinarianId."],
    });
  });

  it("returns both versions for STALE_VERSION so the UI can keep local changes and reload explicitly", () => {
    expect(toActionFailure(new errors.ConsultationStaleVersionError(ID, 3, 5))).toEqual({
      ok: false,
      code: "STALE_VERSION",
      message: errors.CONSULTATION_ERROR_MESSAGES.STALE_VERSION,
      expectedVersion: 3,
      currentVersion: 5,
    });
  });

  it.each([
    ["PATIENT_NOT_FOUND", new errors.ConsultationPatientNotFoundError(ID)],
    ["PATIENT_INACTIVE", new errors.ConsultationPatientInactiveError(ID)],
    ["NOT_FOUND", new errors.ConsultationNotFoundError(ID)],
    ["DEACTIVATED", new errors.ConsultationDeactivatedError(ID)],
    ["CLOSED", new errors.ConsultationClosedError(ID)],
  ] as const)("maps %s to a code and its safe message only", (code, error) => {
    const failure = toActionFailure(error);
    expect(failure).toEqual({ ok: false, code, message: errors.CONSULTATION_ERROR_MESSAGES[code] });
    expect(Object.keys(failure!).sort()).toEqual(["code", "message", "ok"]);
  });

  it.each([
    ["a plain Error", new Error("connection refused at 10.0.0.5")],
    ["a Prisma error", new Prisma.PrismaClientKnownRequestError("Unique constraint failed on SECRETO", { code: "P2002", clientVersion: "7" })],
    ["a string", "boom"],
    ["null", null],
  ])("returns null for %s (unexpected)", (_label, error) => {
    expect(toActionFailure(error)).toBeNull();
  });
});

describe("unexpectedFailure", () => {
  it("is a generic message with no details", () => {
    expect(unexpectedFailure()).toEqual({ ok: false, code: "UNEXPECTED", message: UNEXPECTED_ERROR_MESSAGE });
  });
});

describe("describeUnexpectedError", () => {
  it("keeps only the class name and the Prisma code", () => {
    const error = new Prisma.PrismaClientKnownRequestError('SELECT "diagnosis" … value SECRETO_CLINICO', {
      code: "P2002",
      clientVersion: "7",
      meta: { target: ["SECRETO_CLINICO"] },
    });
    const described = describeUnexpectedError(error);
    expect(described).toEqual({ name: "PrismaClientKnownRequestError", code: "P2002" });
    expect(JSON.stringify(described)).not.toContain("SECRETO");
  });

  it("drops messages, stacks and non-Prisma codes", () => {
    const error = Object.assign(new Error("Paciente con diagnóstico X"), { code: "ECONNREFUSED" });
    expect(describeUnexpectedError(error)).toEqual({ name: "Error" });
    expect(describeUnexpectedError("texto clínico")).toEqual({ name: "string" });
    expect(describeUnexpectedError(null)).toEqual({ name: "object" });
  });
});
