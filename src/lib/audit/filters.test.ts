import { describe, expect, it } from "vitest";
import { parseAuditLogFilters, startOfClinicDay, startOfNextClinicDay } from "./filters";

describe("parseAuditLogFilters", () => {
  it("keeps valid filters", () => {
    expect(
      parseAuditLogFilters({ actorId: "u1", entityType: "User", entityId: "x", from: "2026-11-01", to: "2026-11-10" }),
    ).toEqual({ actorId: "u1", entityType: "User", entityId: "x", from: "2026-11-01", to: "2026-11-10" });
  });

  it("drops malformed or empty values instead of failing", () => {
    expect(parseAuditLogFilters({ from: "ayer", to: "", entityId: "   ", actorId: ["a", "b"] })).toEqual({ actorId: "a" });
  });
});

describe("clinic day boundaries (America/El_Salvador, UTC-6)", () => {
  it("starts the day at 06:00 UTC", () => {
    expect(startOfClinicDay("2026-11-10").toISOString()).toBe("2026-11-10T06:00:00.000Z");
  });

  it("ends the day (exclusive) at 06:00 UTC the next day", () => {
    expect(startOfNextClinicDay("2026-11-10").toISOString()).toBe("2026-11-11T06:00:00.000Z");
  });
});
