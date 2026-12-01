import { CLINIC_TIME_ZONE, clinicYear } from '@/lib/time/clinic-date'

const SHORT_DATE = new Intl.DateTimeFormat('es-SV', {
  day: 'numeric',
  month: 'short',
  timeZone: CLINIC_TIME_ZONE,
})

const SHORT_DATE_WITH_YEAR = new Intl.DateTimeFormat('es-SV', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: CLINIC_TIME_ZONE,
})

/** «~2 años», «8 meses», «menos de 1 mes»; `~` marks an estimated birth date. */
export function formatAge(months: number, estimated: boolean): string {
  const prefix = estimated ? '~' : ''
  if (months < 1) return 'menos de 1 mes'
  if (months < 12) return `${prefix}${months} ${months === 1 ? 'mes' : 'meses'}`
  const years = Math.floor(months / 12)
  return `${prefix}${years} ${years === 1 ? 'año' : 'años'}`
}

/** «3 jun» this year, «3 jun 2025» otherwise. */
export function formatShortDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  return (clinicYear(date) === clinicYear(now) ? SHORT_DATE : SHORT_DATE_WITH_YEAR).format(date)
}

/** «canela, chelita y domi» */
export function formatList(items: string[]): string {
  return new Intl.ListFormat('es', { type: 'conjunction' }).format(items)
}

const TIME = new Intl.DateTimeFormat('es-SV', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: CLINIC_TIME_ZONE,
})

/** «8:12 a. m.» in clinic time. */
export function formatTime(iso: string): string {
  return TIME.format(new Date(iso))
}

const WEEKDAY_DATE = new Intl.DateTimeFormat('es-SV', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: CLINIC_TIME_ZONE,
})

/** «mar, 1 dic» in clinic time. */
export function formatWeekdayDate(iso: string): string {
  return WEEKDAY_DATE.format(new Date(iso))
}
