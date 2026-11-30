import type { AuditChanges, DiffOptions } from "./types";

/** Never stored in `changes`: secrets and bookkeeping fields. */
export const ALWAYS_OMITTED_FIELDS: readonly string[] = [
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "idToken",
  "secret",
  "createdAt",
  "updatedAt",
  "createdById",
  "updatedById",
];

/** Stored instead of a value that isn't in `keepValues`. */
export const REDACTED = "[redactado]";

function redact(value: unknown): unknown {
  return value === null ? null : REDACTED;
}

/** JSON-safe form of a value: Dates as ISO strings, undefined as null. */
function normalize(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** Key-order independent serialization, used to compare JSON values. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Whether `key` keeps its value: listed itself, or matched by a "prefix.*" entry. */
function keeps(kept: ReadonlySet<string> | null, key: string): boolean {
  if (!kept) return true;
  if (kept.has(key)) return true;
  const dot = key.indexOf(".");
  return dot > 0 && kept.has(`${key.slice(0, dot)}.*`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Shallow diff of two records as `{ field: { from, to } }`.
 * JSON fields (objects/arrays) are compared deeply and stored whole when changed,
 * unless `keepValues` is set and they aren't in it (then they're redacted).
 * Fields listed in `expand` (JSON objects such as `fieldValues`) are compared
 * one key deeper and logged as `field.key`, so the bitácora shows which
 * configurable field changed. Pass `{}` as `before` for a create.
 */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  options: DiffOptions = {},
): AuditChanges {
  const omitted = new Set([...ALWAYS_OMITTED_FIELDS, ...(options.omit ?? [])]);
  const kept = options.keepValues ? new Set(options.keepValues) : null;
  const expanded = new Set(options.expand ?? []);
  const changes: AuditChanges = {};

  const record = (key: string, fromValue: unknown, toValue: unknown) => {
    const from = normalize(fromValue);
    const to = normalize(toValue);
    if (stableStringify(from) === stableStringify(to)) return;
    changes[key] = keeps(kept, key) ? { from, to } : { from: redact(from), to: redact(to) };
  };

  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (omitted.has(key)) continue;
    const from = before[key];
    const to = after[key];
    if (expanded.has(key) && (from == null || isPlainObject(from)) && (to == null || isPlainObject(to))) {
      const fromObject = (from ?? {}) as Record<string, unknown>;
      const toObject = (to ?? {}) as Record<string, unknown>;
      for (const inner of new Set([...Object.keys(fromObject), ...Object.keys(toObject)])) {
        record(`${key}.${inner}`, fromObject[inner], toObject[inner]);
      }
      continue;
    }
    record(key, from, to);
  }
  return changes;
}
