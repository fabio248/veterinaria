import { Badge } from "@/components/ui";
import type { ConsultationStatus } from "@/generated/prisma/enums";
import { CONSULTATION_STATUS_LABELS } from "../../ui/format";

/** DRAFT / CLOSED with icon and text (never color alone). */
export function ConsultationStatusBadge({ status }: { status: ConsultationStatus }) {
  return status === "DRAFT" ? (
    <Badge shape="square" tone="warning" icon="edit">
      {CONSULTATION_STATUS_LABELS[status]}
    </Badge>
  ) : (
    <Badge shape="square" tone="success" icon="check">
      {CONSULTATION_STATUS_LABELS[status]}
    </Badge>
  );
}
