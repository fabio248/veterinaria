import type { ConsultationStatus } from "@/generated/prisma/enums";
import { CONSULTATION_STATUS_LABELS } from "../../ui/format";
import styles from "./clinical.module.scss";

const ICONS: Record<ConsultationStatus, string> = { DRAFT: "✎", CLOSED: "✓" };

/** DRAFT / CLOSED with icon and text (never color alone). */
export function ConsultationStatusBadge({ status }: { status: ConsultationStatus }) {
  return (
    <span className={styles.badge} data-status={status}>
      <span aria-hidden="true">{ICONS[status]}</span>
      {CONSULTATION_STATUS_LABELS[status]}
    </span>
  );
}
