export const AGE_UNIT = {
  YEARS: 'years',
  MONTHS: 'months',
} as const

export type AgeUnit = (typeof AGE_UNIT)[keyof typeof AGE_UNIT]

export const AGE_LIMITS = {
  [AGE_UNIT.YEARS]: 30,
  [AGE_UNIT.MONTHS]: 23,
} satisfies Record<AgeUnit, number>

const NEWBORN_DAYS = 15

/**
 * Estimated birth date from an approximate age, relative to the clinic-local
 * `today` (`YYYY-MM-DD`). Lands on day 1 of the resulting month; «menos de 1 mes»
 * (`amount` 0) is today − 15 days. Returns `YYYY-MM-DD`.
 */
export function estimateBirthDate(today: string, amount: number, unit: AgeUnit): string {
  if (!Number.isInteger(amount) || amount < 0 || amount > AGE_LIMITS[unit]) {
    throw new RangeError(`Age out of range: ${amount} ${unit}`)
  }

  const [year, month] = today.split('-').map(Number)
  if (amount === 0 && unit === AGE_UNIT.MONTHS) {
    const date = new Date(`${today}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() - NEWBORN_DAYS)
    return date.toISOString().slice(0, 10)
  }

  const monthsBack = unit === AGE_UNIT.YEARS ? amount * 12 : amount
  const date = new Date(Date.UTC(year, month - 1 - monthsBack, 1))
  return date.toISOString().slice(0, 10)
}

/** Whole months between a `YYYY-MM-DD` birth date and `today` (never negative). */
export function ageInMonths(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0)
  return Math.max(0, months)
}
