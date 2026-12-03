import type { SessionUser } from "@/lib/auth/types";
import { CLINIC_TIME_ZONE } from "@/lib/time/clinic-date";
import type { ReportMeta } from "../pdf/components";

const generatedFormat = new Intl.DateTimeFormat("es-SV", { timeZone: CLINIC_TIME_ZONE, dateStyle: "long", timeStyle: "short" });
const dayStamp = new Intl.DateTimeFormat("en-CA", { timeZone: CLINIC_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** «Generado el 3 de diciembre de 2026, 10:15 a. m. por Médico Dev» (clinic time). */
export function reportMeta(user: Pick<SessionUser, "name">, now: Date = new Date()): ReportMeta {
  return { generatedAt: generatedFormat.format(now), generatedBy: user.name };
}

/** The clinic day of `date` as YYYY-MM-DD, for file names. */
export function fileDay(date: Date = new Date()): string {
  return dayStamp.format(date);
}
