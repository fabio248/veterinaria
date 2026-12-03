/**
 * Display formatting of the clinical screens (Spanish, El Salvador time).
 * Pure; safe for server and client components.
 */
import type { ConsultationStatus, PatientSpecies } from "@/generated/prisma/enums";
import { CLINIC_TIME_ZONE } from "@/lib/time/clinic-date";

const dateTimeFormat = new Intl.DateTimeFormat("es-SV", { timeZone: CLINIC_TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
const numberFormat = new Intl.NumberFormat("es-SV", { maximumFractionDigits: 3 });

/** "15 nov 2026, 9:00 a. m." in clinic time. */
export function formatDateTime(value: Date): string {
  return dateTimeFormat.format(value);
}

/** A stored measurement for display ("38.5"); no rounding beyond 3 decimals. */
export function formatMeasurement(value: number): string {
  return numberFormat.format(value);
}

export const SPECIES_LABELS: Record<PatientSpecies, string> = {
  DOG: "Perro",
  CAT: "Gato",
  BIRD: "Ave",
  RABBIT: "Conejo",
  REPTILE: "Reptil",
  OTHER: "Otra especie",
};

export const CONSULTATION_STATUS_LABELS: Record<ConsultationStatus, string> = {
  DRAFT: "Borrador",
  CLOSED: "Cerrada",
};

/** History filter values used in the URL (?estado=…), in Spanish. */
export const HISTORY_FILTERS = [
  { value: "todas", label: "Todas", status: undefined },
  { value: "borradores", label: "Borradores", status: "DRAFT" },
  { value: "cerradas", label: "Cerradas", status: "CLOSED" },
] as const satisfies readonly { value: string; label: string; status: ConsultationStatus | undefined }[];

export type HistoryFilterValue = (typeof HISTORY_FILTERS)[number]["value"];

/** The filter for a raw ?estado= value; anything unknown means "todas". */
export function parseHistoryFilter(raw: unknown): (typeof HISTORY_FILTERS)[number] {
  return HISTORY_FILTERS.find((filter) => filter.value === raw) ?? HISTORY_FILTERS[0];
}
