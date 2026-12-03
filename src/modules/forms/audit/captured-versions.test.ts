import { describe, expect, it } from "vitest";
import { capturedVersions, type AuditHistoryRow } from "./captured-versions";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, minute));
const row = (id: string, minute: number, changes: Record<string, unknown>, entityId = "c1"): AuditHistoryRow => ({ id, entityId, createdAt: at(minute), changes });

describe("capturedVersions", () => {
  it("follows the version a record was created with, then moved to", () => {
    const result = capturedVersions([
      row("update-on-v2", 3, { "fieldValues.pulso": { from: "80", to: "96" } }),
      row("create", 1, { formVersionId: { from: null, to: "v1" }, "fieldValues.pulso": { from: null, to: "80" } }),
      row("moved", 2, { formVersionId: { from: "v1", to: "v2" }, "fieldValues.nota": { from: null, to: "x" } }),
    ]);
    expect(result.get("create")).toEqual({ before: null, after: "v1" });
    expect(result.get("moved")).toEqual({ before: "v1", after: "v2" });
    expect(result.get("update-on-v2")).toEqual({ before: "v2", after: "v2" });
  });

  it("keeps records apart and reports unknown when nothing was logged", () => {
    const result = capturedVersions([
      row("a", 1, { formVersionId: { from: null, to: "v1" } }, "c1"),
      row("b", 2, { "fieldValues.x": { from: null, to: 1 } }, "c2"),
    ]);
    expect(result.get("b")).toEqual({ before: null, after: null });
  });

  it("ignores malformed entries", () => {
    expect(capturedVersions([row("a", 1, { formVersionId: "v1" })]).get("a")).toEqual({ before: null, after: null });
  });
});
