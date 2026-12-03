/**
 * Which form version a bitácora row's configurable values were captured with.
 *
 * Every audited write that moves a consultation or patient to another form
 * version logs `formVersionId` (before -> after): creates always do, and
 * updates do when the version changes. So the version in effect at any row is
 * the last `formVersionId.to` logged for that record up to that row. No extra
 * storage is needed. Pure: unit-tested.
 */

/** One audit row of a record, as stored. */
export type AuditHistoryRow = { id: string; entityId: string; createdAt: Date; changes: unknown };

/** Versions in effect for one row: `before` reads its old values, `after` its new ones. Null = unknown. */
export type CapturedVersions = { before: string | null; after: string | null };

function loggedVersion(changes: unknown): { from: string | null; to: string | null } | null {
  if (changes === null || typeof changes !== "object") return null;
  const entry = (changes as Record<string, unknown>).formVersionId;
  if (entry === null || typeof entry !== "object") return null;
  const { from, to } = entry as { from?: unknown; to?: unknown };
  return { from: typeof from === "string" ? from : null, to: typeof to === "string" ? to : null };
}

/**
 * For every row, the versions in effect before and after it. `history` may hold
 * the rows of several records, in any order.
 */
export function capturedVersions(history: readonly AuditHistoryRow[]): Map<string, CapturedVersions> {
  const ordered = [...history].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const current = new Map<string, string | null>();
  const result = new Map<string, CapturedVersions>();
  for (const row of ordered) {
    const logged = loggedVersion(row.changes);
    const before = logged ? logged.from : (current.get(row.entityId) ?? null);
    const after = logged ? logged.to : before;
    result.set(row.id, { before, after });
    current.set(row.entityId, after);
  }
  return result;
}
