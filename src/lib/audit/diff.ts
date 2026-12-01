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

/**
 * Shallow diff of two records as `{ field: { from, to } }`.
 * JSON fields (objects/arrays) are compared deeply and stored whole when changed,
 * unless `keepValues` is set and they aren't in it (then they're redacted).
 * Pass `{}` as `before` for a create.
 */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  options: DiffOptions = {},
): AuditChanges {
  const omitted = new Set([...ALWAYS_OMITTED_FIELDS, ...(options.omit ?? [])]);
  const kept = options.keepValues ? new Set(options.keepValues) : null;
  const changes: AuditChanges = {};

  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (omitted.has(key)) continue;
    const from = normalize(before[key]);
    const to = normalize(after[key]);
    if (stableStringify(from) === stableStringify(to)) continue;
    changes[key] = kept && !kept.has(key) ? { from: redact(from), to: redact(to) } : { from, to };
  }
  return changes;
}
