/** The clinic's civil time zone (UTC−6, no DST). Vercel runs in UTC. */
export const CLINIC_TIME_ZONE = 'America/El_Salvador'

// en-CA formats as YYYY-MM-DD.
const ISO_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Clinic-local calendar date as `YYYY-MM-DD`. */
export function clinicToday(now: Date = new Date()): string {
  return ISO_DATE.format(now)
}

/** Clinic-local year, e.g. for `YYYY-n` file numbers. */
export function clinicYear(now: Date = new Date()): number {
  return Number(clinicToday(now).slice(0, 4))
}

/**
 * A `YYYY-MM-DD` date as the `Date` Prisma expects for `@db.Date` columns
 * (UTC midnight, so no time-zone shift on write).
 */
export function dateOnly(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`)
}
