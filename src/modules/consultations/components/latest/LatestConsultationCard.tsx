import { ButtonLink, Card, CardHeader } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { LatestConsultationResult } from "../../loaders/latest-consultation.loader";
import { formatDateTime } from "../../ui/format";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import styles from "./latest.module.scss";

const TITLE_ID = "ultima-consulta";

/**
 * «Última consulta» on the expediente. Server component. Render it only with a
 * result from loadLatestConsultation, which is null (and nothing is queried)
 * without consultations:read. Shows only what the history list shows: date,
 * status, responsible vet and the short reason / diagnosis previews.
 */
export function LatestConsultationCard({ result, patientId }: { result: LatestConsultationResult; patientId: string }) {
  const latest = result.kind === "ok" ? result.latest : null;
  return (
    <Card as="section" padding="sm" aria-labelledby={TITLE_ID}>
      <CardHeader size="sm" titleId={TITLE_ID} title="Última consulta" actions={latest ? <ConsultationStatusBadge status={latest.status} /> : undefined} />
      {latest ? (
        <div className={styles.body}>
          <p className={styles.headline}>
            <time dateTime={latest.attendedAt.toISOString()}>{formatDateTime(latest.attendedAt)}</time>
            {latest.chiefComplaintPreview && <> · {latest.chiefComplaintPreview}</>}
          </p>
          {latest.diagnosisPreview && (
            <p className={styles.line}>
              <span className={clinical.muted}>Diagnóstico:</span> {latest.diagnosisPreview}
            </p>
          )}
          <p className={styles.meta}>
            <span className={clinical.srOnly}>Responsable: </span>
            {latest.veterinarian.name}
          </p>
        </div>
      ) : (
        <p className={clinical.muted}>
          {result.kind === "ok" ? "Este paciente aún no tiene consultas registradas." : "No se pudo cargar la última consulta. Puedes verla en el historial clínico."}
        </p>
      )}
      <div className={styles.links}>
        {latest && (
          <ButtonLink href={ROUTES.clinical.detail(latest.id)} variant="text" iconEnd="chevron-right">
            Ver consulta
          </ButtonLink>
        )}
        <ButtonLink href={ROUTES.clinical.history(patientId)} variant="text" iconEnd="chevron-right">
          Ver historial clínico
        </ButtonLink>
      </div>
    </Card>
  );
}
