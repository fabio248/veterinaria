import "server-only";

import { SPECIES_LABEL, VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { QUEUE_VIEW, QUEUE_VIEW_LABEL } from "@/i18n/es/queue";
import { dailyQueueReportCopy as copy } from "@/i18n/es/reports";
import type { SessionUser } from "@/lib/auth/types";
import { can } from "@/lib/auth/authorize";
import { prisma } from "@/lib/prisma";
import { CLINIC_TIME_ZONE } from "@/lib/time/clinic-date";
import { formatPhone } from "@/modules/people/phone";
import { personRepository } from "@/modules/people/repository/person.repository";
import type { QueueEntryView } from "@/modules/queue/schema/queue.schema";
import { queueService } from "@/modules/queue/service/queue.service";
import type { DailyQueueReport, DailyQueueRow } from "../documents/DailyQueuePdf";
import { reportMeta } from "./meta";

const timeFormat = new Intl.DateTimeFormat("es-SV", { timeZone: CLINIC_TIME_ZONE, timeStyle: "short" });
const dayFormat = new Intl.DateTimeFormat("es-SV", { timeZone: "UTC", dateStyle: "full" });

function toRow(entry: QueueEntryView, phones: Map<string, string | null> | null): DailyQueueRow {
  const phone = phones?.get(entry.owner.id);
  const species = entry.patient.speciesOther ?? SPECIES_LABEL[entry.patient.species];
  return {
    turn: String(entry.turnNumber),
    arrived: timeFormat.format(new Date(entry.arrivedAt)),
    patient: entry.patient.name,
    patientLine: `${species} · N.º ${entry.patient.fileNumber}`,
    owner: entry.owner.displayName,
    // In full with the owner data permission (patients:read); masked, as the queue shows it, otherwise.
    ownerLine: phones ? (phone ? formatPhone(phone) : null) : entry.owner.phoneMasked,
    reasons: entry.reasons.length > 0 ? entry.reasons.map((reason) => VISIT_REASON_LABEL[reason]).join(", ") : "—",
    emergency: entry.isEmergency,
    attendedBy: entry.attendingBy?.displayName ?? null,
  };
}

/**
 * «Atenciones del día»: today's queue (the screen's snapshot), totals and one table per state.
 * The caller checked `queue:manage`, the queue screen's permission.
 */
export async function buildDailyQueueReport(user: SessionUser, now: Date = new Date()): Promise<{ report: DailyQueueReport; day: string }> {
  const snapshot = await queueService.snapshot(now);
  const groups = [
    { title: QUEUE_VIEW_LABEL[QUEUE_VIEW.DONE], rows: snapshot.done },
    { title: QUEUE_VIEW_LABEL[QUEUE_VIEW.IN_CONSULTATION], rows: snapshot.inConsultation },
    { title: QUEUE_VIEW_LABEL[QUEUE_VIEW.WAITING], rows: snapshot.waiting },
    { title: QUEUE_VIEW_LABEL[QUEUE_VIEW.NO_SHOW], rows: snapshot.noShow },
    { title: QUEUE_VIEW_LABEL[QUEUE_VIEW.CANCELLED], rows: snapshot.cancelled },
  ];
  const everyEntry = [...groups.flatMap((group) => group.rows), ...snapshot.openFromPreviousDays];
  const phones = can(user, "patients:read")
    ? await personRepository.phonesById(prisma, [...new Set(everyEntry.map((entry) => entry.owner.id))])
    : null;
  const toRowWithPhone = (entry: QueueEntryView) => toRow(entry, phones);
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  return {
    day: snapshot.clinicDate,
    report: {
      meta: reportMeta(user, now),
      day: dayFormat.format(new Date(`${snapshot.clinicDate}T00:00:00Z`)),
      summary: [{ label: copy.total, value: String(total) }, ...groups.map((group) => ({ label: group.title, value: String(group.rows.length) }))],
      groups: [
        ...groups.map((group) => ({ title: group.title, rows: group.rows.map(toRowWithPhone) })),
        ...(snapshot.openFromPreviousDays.length > 0 ? [{ title: copy.previousDays, rows: snapshot.openFromPreviousDays.map(toRowWithPhone) }] : []),
      ],
    },
  };
}
