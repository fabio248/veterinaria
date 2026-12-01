import "server-only";
import { prisma } from "@/lib/prisma";
import { CLINIC_TIME_ZONE } from "./filters";

/**
 * Readable names for the records on one page of the bitácora («Médico Dev», «Copito (2026-3)»,
 * «Copito, 1 dic») instead of raw ids. Read-only, one query per entity type for the ids on the
 * page (never one per row), selecting only the fields a label needs. Labels never carry clinical
 * content: a consultation is named by its patient and date, never by its SOAP notes, diagnosis
 * or plan. Records that can't be resolved (or that the viewer may not see) get no label, and the
 * page falls back to the id.
 */

export type RecordRef = { entityType: string; entityId: string };

/** What the viewer may see besides users (who already appear as actors). */
export type RecordLabelAccess = {
  /** `patients:read`: patients, people, visits and queue entries. */
  patients: boolean;
  /** `consultations:read`: consultations (patient name and date only). */
  consultations: boolean;
};

const dayFormat = new Intl.DateTimeFormat("es-SV", { timeZone: CLINIC_TIME_ZONE, day: "numeric", month: "short" });

/** «1 dic» in clinic time. */
export function formatLabelDay(date: Date): string {
  return dayFormat.format(date);
}

type Resolver = {
  access: keyof RecordLabelAccess | null;
  load: (ids: string[]) => Promise<[id: string, label: string][]>;
};

const RESOLVERS: Record<string, Resolver> = {
  User: {
    access: null,
    load: async (ids) => {
      const rows = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
      return rows.map((row) => [row.id, row.name]);
    },
  },
  Person: {
    access: "patients",
    load: async (ids) => {
      const rows = await prisma.person.findMany({
        where: { id: { in: ids } },
        select: { id: true, firstNames: true, lastNames: true },
      });
      return rows.map((row) => [row.id, `${row.firstNames} ${row.lastNames}`]);
    },
  },
  Patient: {
    access: "patients",
    load: async (ids) => {
      const rows = await prisma.patient.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, fileNumber: true },
      });
      return rows.map((row) => [row.id, `${row.name} (${row.fileNumber})`]);
    },
  },
  Visit: {
    access: "patients",
    load: async (ids) => {
      const rows = await prisma.visit.findMany({
        where: { id: { in: ids } },
        select: { id: true, createdAt: true, patient: { select: { name: true } } },
      });
      return rows.map((row) => [row.id, `${row.patient.name}, ${formatLabelDay(row.createdAt)}`]);
    },
  },
  QueueEntry: {
    access: "patients",
    load: async (ids) => {
      const rows = await prisma.queueEntry.findMany({
        where: { id: { in: ids } },
        select: { id: true, turnNumber: true, arrivedAt: true, patient: { select: { name: true } } },
      });
      return rows.map((row) => [row.id, `${row.patient.name}, n.º ${row.turnNumber}, ${formatLabelDay(row.arrivedAt)}`]);
    },
  },
  Consultation: {
    access: "consultations",
    load: async (ids) => {
      const rows = await prisma.consultation.findMany({
        where: { id: { in: ids } },
        // Patient name and date only: no SOAP, diagnosis, plan or vitals.
        select: { id: true, attendedAt: true, patient: { select: { name: true } } },
      });
      return rows.map((row) => [row.id, `${row.patient.name}, ${formatLabelDay(row.attendedAt)}`]);
    },
  },
};

export function recordKey(entityType: string, entityId: string): string {
  return `${entityType}:${entityId}`;
}

/**
 * Labels keyed by `recordKey(entityType, entityId)` for the given rows. Callers must have checked
 * `audit:read`; `access` comes from the viewer's permissions.
 */
export async function resolveRecordLabels(
  refs: readonly RecordRef[],
  access: RecordLabelAccess,
): Promise<Map<string, string>> {
  const idsByType = new Map<string, Set<string>>();
  for (const { entityType, entityId } of refs) {
    // Own keys only: an entity type such as "constructor" must not reach Object.prototype.
    const resolver = Object.hasOwn(RESOLVERS, entityType) ? RESOLVERS[entityType] : undefined;
    if (!resolver || (resolver.access && !access[resolver.access])) continue;
    const ids = idsByType.get(entityType) ?? new Set<string>();
    ids.add(entityId);
    idsByType.set(entityType, ids);
  }

  const resolved = await Promise.all(
    Array.from(idsByType, async ([entityType, ids]) => {
      const rows = await RESOLVERS[entityType].load(Array.from(ids));
      return rows.map(([id, label]) => [recordKey(entityType, id), label] as const);
    }),
  );
  return new Map(resolved.flat());
}
