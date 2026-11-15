/**
 * Read-only view model of a stored physical exam. Pure.
 *
 * Shows the catalog systems that were recorded (in exam order), then any
 * system stored under a key outside the catalog, so nothing saved is hidden.
 * Entries in an unexpected shape are flagged, never printed raw.
 */
import { PHYSICAL_EXAM_STATUS, type PhysicalExamStatus } from "../constants";
import { PHYSICAL_EXAM_STATUS_LABELS, PHYSICAL_EXAM_SYSTEMS } from "./clinical-catalog";

export type PhysicalExamViewEntry = {
  key: string;
  label: string;
  /** True for systems outside the catalog. */
  additional: boolean;
  status: PhysicalExamStatus | null;
  statusLabel: string;
  notes: string | null;
};

const STATUS_VALUES: ReadonlySet<string> = new Set(Object.values(PHYSICAL_EXAM_STATUS));
const CATALOG_LABELS: ReadonlyMap<string, string> = new Map(PHYSICAL_EXAM_SYSTEMS.map((system) => [system.key, system.label]));
export const UNRECOGNIZED_ENTRY_LABEL = "Registro en un formato no reconocido";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** "sistema_antiguo" -> "Sistema antiguo". */
function humanizeKey(key: string): string {
  const words = key.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

function toEntry(key: string, stored: unknown): PhysicalExamViewEntry {
  const additional = !CATALOG_LABELS.has(key);
  const label = CATALOG_LABELS.get(key) ?? humanizeKey(key);
  if (!isRecord(stored) || typeof stored.status !== "string" || !STATUS_VALUES.has(stored.status)) {
    return { key, label, additional, status: null, statusLabel: UNRECOGNIZED_ENTRY_LABEL, notes: null };
  }
  const status = stored.status as PhysicalExamStatus;
  const notes = typeof stored.notes === "string" && stored.notes.trim() !== "" ? stored.notes : null;
  return { key, label, additional, status, statusLabel: PHYSICAL_EXAM_STATUS_LABELS[status], notes };
}

/** Recorded systems for display; empty when there is no exam. */
export function physicalExamView(stored: unknown): PhysicalExamViewEntry[] {
  if (!isRecord(stored)) return [];
  const catalog = PHYSICAL_EXAM_SYSTEMS.filter(({ key }) => Object.hasOwn(stored, key)).map(({ key }) => toEntry(key, stored[key]));
  const additional = Object.keys(stored)
    .filter((key) => !CATALOG_LABELS.has(key))
    .sort()
    .map((key) => toEntry(key, stored[key]));
  return [...catalog, ...additional];
}

/** Catalog systems with no entry: shown as "sin registrar" so the reader knows they weren't recorded. */
export function unrecordedCatalogSystems(stored: unknown): string[] {
  const record = isRecord(stored) ? stored : {};
  return PHYSICAL_EXAM_SYSTEMS.filter(({ key }) => !Object.hasOwn(record, key)).map(({ label }) => label);
}
