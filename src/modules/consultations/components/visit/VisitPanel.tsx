import { QueueStatus, type VisitReason } from "@/generated/prisma/enums";
import { RecordActions } from "@/app/(app)/pacientes/[pacienteId]/_components/RecordActions";
import styles from "./visit.module.scss";
import { VisitReasonsEditor } from "./VisitReasonsEditor";

export type VisitPanelProps = {
  visitId: string;
  entry: { id: string; turnNumber: number; reasons: VisitReason[]; isEmergency: boolean; status?: QueueStatus };
  readOnly?: boolean;
};

/**
 * The queue visit a consultation belongs to: turn, editable motivo and the
 * queue actions («Marcar como atendido», «Devolver a la cola»).
 */
export function VisitPanel({ visitId, entry, readOnly = false }: VisitPanelProps) {
  return (
    <section className={styles.panel} aria-labelledby="visita-titulo">
      <h2 id="visita-titulo" className={styles.title}>
        Visita · turno {entry.turnNumber}
      </h2>
      <VisitReasonsEditor visitId={visitId} reasons={entry.reasons} isEmergency={entry.isEmergency} readOnly={readOnly} />
      {entry.status === QueueStatus.IN_CONSULTATION && <RecordActions entryId={entry.id} isInConsultation openEntry={null} />}
    </section>
  );
}
