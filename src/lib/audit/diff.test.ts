import { describe, expect, it } from "vitest";
import { diff, REDACTED } from "./diff";

describe("diff", () => {
  it("returns only changed fields as { from, to }", () => {
    expect(diff({ name: "Ana", email: "a@x.com" }, { name: "Ana María", email: "a@x.com" })).toEqual({
      name: { from: "Ana", to: "Ana María" },
    });
  });

  it("always omits secrets", () => {
    const changes = diff(
      { password: "old-hash", passwordHash: "h1", token: "t1", accessToken: "a1", refreshToken: "r1", idToken: "i1" },
      { password: "new-hash", passwordHash: "h2", token: "t2", accessToken: "a2", refreshToken: "r2", idToken: "i2" },
    );
    expect(changes).toEqual({});
  });

  it("omits timestamps and actor bookkeeping fields", () => {
    const changes = diff(
      { createdAt: new Date(1), updatedAt: new Date(1), createdById: "a", updatedById: "a" },
      { createdAt: new Date(2), updatedAt: new Date(2), createdById: "b", updatedById: "b" },
    );
    expect(changes).toEqual({});
  });

  it("honors extra omitted fields", () => {
    expect(diff({ note: "a", name: "x" }, { note: "b", name: "y" }, { omit: ["note"] })).toEqual({
      name: { from: "x", to: "y" },
    });
  });

  it("treats a create as from null", () => {
    expect(diff({}, { id: "1", active: true })).toEqual({
      id: { from: null, to: "1" },
      active: { from: null, to: true },
    });
  });

  it("stores JSON fields whole when they change, ignoring key order", () => {
    const before = { form: { weight: 4, notes: "ok" } };
    expect(diff(before, { form: { notes: "ok", weight: 4 } })).toEqual({});
    expect(diff(before, { form: { weight: 5, notes: "ok" } })).toEqual({
      form: { from: { weight: 4, notes: "ok" }, to: { weight: 5, notes: "ok" } },
    });
  });

  describe("keepValues (sensitive models)", () => {
    const keepValues = ["status", "patientId"];

    it("keeps allowed values and redacts every other changed field", () => {
      const changes = diff(
        { status: "DRAFT", patientId: "p1", diagnosis: "Otitis", weightKg: 4.2 },
        { status: "CLOSED", patientId: "p1", diagnosis: "Otitis externa", weightKg: 4.5 },
        { keepValues },
      );
      expect(changes).toEqual({
        status: { from: "DRAFT", to: "CLOSED" },
        diagnosis: { from: REDACTED, to: REDACTED },
        weightKg: { from: REDACTED, to: REDACTED },
      });
    });

    it("redacts JSON sections whole, without leaking nested values", () => {
      const changes = diff(
        { physicalExam: { skin: { notes: "Lesión en oreja" } } },
        { physicalExam: { skin: { notes: "Lesión en oreja izquierda" } } },
        { keepValues },
      );
      expect(changes).toEqual({ physicalExam: { from: REDACTED, to: REDACTED } });
      expect(JSON.stringify(changes)).not.toContain("Lesión");
    });

    it("keeps null visible so filling in or clearing a field is still traceable", () => {
      expect(diff({ plan: null, chiefComplaint: "Vómito" }, { plan: "Dieta blanda", chiefComplaint: null }, { keepValues })).toEqual({
        plan: { from: null, to: REDACTED },
        chiefComplaint: { from: REDACTED, to: null },
      });
    });

    it("redacts a create except for allowed fields", () => {
      expect(diff({}, { status: "DRAFT", subjective: "Decaído", objective: null }, { keepValues })).toEqual({
        status: { from: null, to: "DRAFT" },
        subjective: { from: null, to: REDACTED },
      });
    });

    it("still compares real values, so unchanged sensitive fields are not listed", () => {
      expect(diff({ diagnosis: "Otitis" }, { diagnosis: "Otitis" }, { keepValues })).toEqual({});
    });

    it("applies omit before keepValues", () => {
      expect(diff({ version: 1, diagnosis: "a" }, { version: 2, diagnosis: "b" }, { keepValues, omit: ["version"] })).toEqual({
        diagnosis: { from: REDACTED, to: REDACTED },
      });
    });
  });

  describe("expand (configurable fields)", () => {
    it("logs one entry per changed key, values kept with a field.* allow-list", () => {
      const changes = diff(
        { fieldValues: { mucosas: "rosadas", peso: 3, sin_cambio: "x" }, diagnosis: "a" },
        { fieldValues: { mucosas: "palidas", sin_cambio: "x", nuevo: true }, diagnosis: "b" },
        { expand: ["fieldValues"], keepValues: ["fieldValues.*"] },
      );
      expect(changes).toEqual({
        "fieldValues.mucosas": { from: "rosadas", to: "palidas" },
        "fieldValues.peso": { from: 3, to: null },
        "fieldValues.nuevo": { from: null, to: true },
        diagnosis: { from: REDACTED, to: REDACTED },
      });
    });

    it("treats null as an empty object and compares nested values deeply", () => {
      expect(diff({ fieldValues: null }, { fieldValues: { e: ["a", "b"] } }, { expand: ["fieldValues"] })).toEqual({
        "fieldValues.e": { from: null, to: ["a", "b"] },
      });
      expect(diff({ fieldValues: { e: { selected: ["a"], other: "x" } } }, { fieldValues: { e: { other: "x", selected: ["a"] } } }, { expand: ["fieldValues"] })).toEqual({});
    });

    it("without the allow-list entry, expanded values are redacted", () => {
      expect(diff({ fieldValues: { a: "x" } }, { fieldValues: { a: "y" } }, { expand: ["fieldValues"], keepValues: ["status"] })).toEqual({
        "fieldValues.a": { from: REDACTED, to: REDACTED },
      });
    });
  });

  it("serializes dates as ISO strings", () => {
    const changes = diff({ birthDate: new Date("2020-01-01T00:00:00Z") }, { birthDate: new Date("2021-01-01T00:00:00Z") });
    expect(changes).toEqual({
      birthDate: { from: "2020-01-01T00:00:00.000Z", to: "2021-01-01T00:00:00.000Z" },
    });
  });
});
