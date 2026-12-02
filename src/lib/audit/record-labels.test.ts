/**
 * Unit tests of the bitácora record labels. No database: `@/lib/prisma` is mocked with one
 * `findMany` per model, so the tests check the batching (one query per type), the selected fields
 * (never clinical content) and the fallbacks.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const db = vi.hoisted(() => {
  type FindManyArgs = { where: { id: { in: string[] } }; select: Record<string, unknown> };
  const model = () => ({ findMany: vi.fn<(args: FindManyArgs) => Promise<unknown[]>>(async () => []) });
  return {
    user: model(),
    person: model(),
    patient: model(),
    visit: model(),
    queueEntry: model(),
    consultation: model(),
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const { formatLabelDay, recordKey, resolveRecordLabels } = await import("./record-labels");

const FULL = { patients: true, consultations: true };
const CLINICAL_FIELDS = [
  "chiefComplaint",
  "subjective",
  "objective",
  "diagnosis",
  "plan",
  "physicalExam",
  "extraData",
  "temperatureC",
  "heartRateBpm",
  "respiratoryRateRpm",
  "capillaryRefillSec",
  "weightKg",
  "note",
  "reasons",
];

/** Every key a `select` (and its nested selects) asks for. */
function selectedKeys(select: Record<string, unknown>): string[] {
  return Object.entries(select).flatMap(([key, value]) =>
    value && typeof value === "object" && "select" in value
      ? [key, ...selectedKeys((value as { select: Record<string, unknown> }).select)]
      : [key],
  );
}

beforeEach(() => {
  for (const model of Object.values(db)) model.findMany.mockReset().mockResolvedValue([]);
});

describe("resolveRecordLabels", () => {
  it("runs one query per entity type for the page's ids, deduplicated", async () => {
    db.user.findMany.mockResolvedValue([{ id: "u1", name: "Médico Dev" }]);
    db.patient.findMany.mockResolvedValue([{ id: "p1", name: "Copito", fileNumber: "2026-3" }]);

    const labels = await resolveRecordLabels(
      [
        { entityType: "User", entityId: "u1" },
        { entityType: "Patient", entityId: "p1" },
        { entityType: "User", entityId: "u1" },
        { entityType: "User", entityId: "u2" },
        { entityType: "Patient", entityId: "p1" },
      ],
      FULL,
    );

    expect(db.user.findMany).toHaveBeenCalledTimes(1);
    expect(db.user.findMany).toHaveBeenCalledWith({ where: { id: { in: ["u1", "u2"] } }, select: { id: true, name: true } });
    expect(db.patient.findMany).toHaveBeenCalledTimes(1);
    expect(db.patient.findMany.mock.lastCall?.[0]).toMatchObject({ where: { id: { in: ["p1"] } } });
    expect(db.consultation.findMany).not.toHaveBeenCalled();

    expect(labels.get(recordKey("User", "u1"))).toBe("Médico Dev");
    expect(labels.get(recordKey("Patient", "p1"))).toBe("Copito (2026-3)");
    // Not found (deleted, or a failed login's email): no label, so the page shows the id.
    expect(labels.has(recordKey("User", "u2"))).toBe(false);
  });

  it("names consultations, visits and queue entries by patient and date, never by clinical content", async () => {
    const attendedAt = new Date("2026-12-01T18:00:00.000Z");
    db.consultation.findMany.mockResolvedValue([{ id: "c1", attendedAt, patient: { name: "Copito" } }]);
    db.visit.findMany.mockResolvedValue([{ id: "v1", createdAt: attendedAt, patient: { name: "Luna" } }]);
    db.queueEntry.findMany.mockResolvedValue([{ id: "q1", turnNumber: 7, arrivedAt: attendedAt, patient: { name: "Coco" } }]);
    db.person.findMany.mockResolvedValue([{ id: "o1", firstNames: "Ana", lastNames: "Ramírez" }]);

    const labels = await resolveRecordLabels(
      [
        { entityType: "Consultation", entityId: "c1" },
        { entityType: "Visit", entityId: "v1" },
        { entityType: "QueueEntry", entityId: "q1" },
        { entityType: "Person", entityId: "o1" },
      ],
      FULL,
    );

    expect(formatLabelDay(attendedAt)).toBe("1 dic");
    expect(labels.get(recordKey("Consultation", "c1"))).toBe("Copito, 1 dic");
    expect(labels.get(recordKey("Visit", "v1"))).toBe("Luna, 1 dic");
    expect(labels.get(recordKey("QueueEntry", "q1"))).toBe("Coco, n.º 7, 1 dic");
    expect(labels.get(recordKey("Person", "o1"))).toBe("Ana Ramírez");

    for (const model of Object.values(db)) {
      for (const [args] of model.findMany.mock.calls) {
        const keys = selectedKeys(args.select);
        expect(keys.filter((key) => CLINICAL_FIELDS.includes(key))).toEqual([]);
      }
    }
    expect(selectedKeys(db.consultation.findMany.mock.lastCall![0].select)).toEqual(["id", "attendedAt", "patient", "name"]);
  });

  it("doesn't look up records the viewer may not see", async () => {
    db.user.findMany.mockResolvedValue([{ id: "u1", name: "Admin Dev" }]);
    const refs = [
      { entityType: "User", entityId: "u1" },
      { entityType: "Patient", entityId: "p1" },
      { entityType: "Consultation", entityId: "c1" },
    ];

    const labels = await resolveRecordLabels(refs, { patients: true, consultations: false });
    expect(db.consultation.findMany).not.toHaveBeenCalled();
    expect(db.patient.findMany).toHaveBeenCalledTimes(1);

    await resolveRecordLabels(refs, { patients: false, consultations: false });
    expect(db.patient.findMany).toHaveBeenCalledTimes(1);
    expect(labels.get(recordKey("User", "u1"))).toBe("Admin Dev");
  });

  it("ignores unknown entity types, including Object.prototype keys, and makes no query for an empty page", async () => {
    const labels = await resolveRecordLabels(
      [
        { entityType: "ItestSomething", entityId: "x" },
        { entityType: "constructor", entityId: "y" },
        { entityType: "__proto__", entityId: "z" },
      ],
      FULL,
    );
    expect(labels.size).toBe(0);
    await resolveRecordLabels([], FULL);
    for (const model of Object.values(db)) expect(model.findMany).not.toHaveBeenCalled();
  });
});
