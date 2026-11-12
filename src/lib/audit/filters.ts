import { z } from "zod";
import type { AuditLogFilters } from "./types";

/** The clinic's timezone. El Salvador has no DST, so the offset is fixed. */
export const CLINIC_TIME_ZONE = "America/El_Salvador";
const CLINIC_UTC_OFFSET = "-06:00";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = z.string().trim().min(1).max(200);

const filtersSchema = z.object({
  actorId: optionalText.optional().catch(undefined),
  entityType: optionalText.optional().catch(undefined),
  entityId: optionalText.optional().catch(undefined),
  from: date.optional().catch(undefined),
  to: date.optional().catch(undefined),
  cursor: optionalText.optional().catch(undefined),
});

type SearchParams = Record<string, string | string[] | undefined>;

/** Reads the viewer filters from the URL, dropping anything malformed. */
export function parseAuditLogFilters(searchParams: SearchParams): AuditLogFilters {
  const first = (key: string) => {
    const value = searchParams[key];
    return (Array.isArray(value) ? value[0] : value) || undefined;
  };
  return filtersSchema.parse({
    actorId: first("actorId"),
    entityType: first("entityType"),
    entityId: first("entityId"),
    from: first("from"),
    to: first("to"),
    cursor: first("cursor"),
  });
}

/** Start of a clinic-local day (YYYY-MM-DD) as a UTC instant. */
export function startOfClinicDay(day: string): Date {
  return new Date(`${day}T00:00:00${CLINIC_UTC_OFFSET}`);
}

/** Start of the clinic-local day after `day`, for exclusive upper bounds. */
export function startOfNextClinicDay(day: string): Date {
  const start = startOfClinicDay(day);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}
