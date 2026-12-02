"use client";

import { useRef, useState } from "react";
import { VisitReason } from "@/generated/prisma/enums";
import { VISIT_REASON_LABEL } from "@/i18n/es/enums";
import { updateVisitReasonsAction } from "../../actions/consultation.actions";
import { Badge, Choice, ChoiceGroup, InlineMessage } from "@/components/ui";
import styles from "./visit.module.scss";

/** Chips, in the arrival screen's order. EMERGENCY follows the queue's emergency switch, not a chip. */
const EDITABLE_REASONS = Object.values(VisitReason).filter((reason) => reason !== VisitReason.EMERGENCY);

type Status = { tone: "saving" | "saved" | "error"; message: string } | null;

export type VisitReasonsEditorProps = {
  visitId: string;
  reasons: VisitReason[];
  isEmergency: boolean;
  /** Closed consultation: shown, not editable. */
  readOnly?: boolean;
};

/**
 * «Motivo de la visita», editable from the consultation (round-3 decision).
 * Each tap saves at once (no save button to forget); saves are serialized
 * and the last choice wins. Every change is logged in the bitácora on the
 * queue entry (before -> after).
 */
export function VisitReasonsEditor({ visitId, reasons: initial, isEmergency, readOnly = false }: VisitReasonsEditorProps) {
  const [reasons, setReasons] = useState<VisitReason[]>(initial.filter((reason) => reason !== VisitReason.EMERGENCY));
  const [status, setStatus] = useState<Status>(null);
  const queue = useRef(Promise.resolve());

  function toggle(reason: VisitReason) {
    const next = reasons.includes(reason) ? reasons.filter((item) => item !== reason) : [...reasons, reason];
    setReasons(next);
    setStatus({ tone: "saving", message: "Guardando motivo…" });
    queue.current = queue.current.then(async () => {
      try {
        const result = await updateVisitReasonsAction({ visitId, reasons: next });
        setStatus(result.ok ? { tone: "saved", message: "Motivo guardado." } : { tone: "error", message: result.message });
      } catch {
        setStatus({ tone: "error", message: "No se pudo guardar el motivo. Revisa tu conexión e intenta de nuevo." });
      }
    });
  }

  return (
    <div className={styles.reasons}>
      {isEmergency && (
        <Badge tone="error" icon="warning">
          Emergencia (se cambia desde la cola)
        </Badge>
      )}
      <ChoiceGroup legend="Motivo de la visita">
        {EDITABLE_REASONS.map((reason) => (
          <Choice
            key={reason}
            type="checkbox"
            appearance="chip"
            label={VISIT_REASON_LABEL[reason]}
            checked={reasons.includes(reason)}
            disabled={readOnly}
            onChange={() => toggle(reason)}
          />
        ))}
      </ChoiceGroup>
      <div role="status" className={styles.status}>
        {status && (
          <InlineMessage tone={status.tone === "error" ? "error" : status.tone === "saved" ? "success" : "neutral"}>{status.message}</InlineMessage>
        )}
      </div>
    </div>
  );
}
