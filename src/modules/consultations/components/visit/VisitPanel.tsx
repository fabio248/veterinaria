import { QueueStatus, type VisitReason } from "@/generated/prisma/enums";
import { RecordActions } from "@/app/(app)/pacientes/[pacienteId]/_components/RecordActions";
import { Card, CardHeader } from "@/components/ui";
import styles from "./visit.module.scss";
import { VisitReasonsEditor } from "./VisitReasonsEditor";

export type VisitPanelProps = {
  visitId: string;
  entry: { id: string; turnNumber: number; reasons: VisitReason[]; isEmergency: boolean; status?: QueueStatus };
  readOnly?: boolean;
  /** false when the screen renders the queue actions itself (the edit form: it saves first). */
  actions?: boolean;
};

/**
 * The queue visit a consultation belongs to: turn, editable motivo and the
 * queue actions («Marcar como atendido», «Devolver a la cola»).
 */
export function VisitPanel({ visitId, entry, readOnly = false, actions = true }: VisitPanelProps) {
  return (
    <Card as="section" padding="sm" aria-labelledby="visita-titulo">
      <CardHeader size="sm" titleId="visita-titulo" title={`Visita · turno ${entry.turnNumber}`} />
      <div className={styles.panel}>
        <VisitReasonsEditor visitId={visitId} reasons={entry.reasons} isEmergency={entry.isEmergency} readOnly={readOnly} />
        {actions && entry.status === QueueStatus.IN_CONSULTATION && <RecordActions entryId={entry.id} isInConsultation openEntry={null} />}
      </div>
    </Card>
  );
}
