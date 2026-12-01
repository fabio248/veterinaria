import Link from "next/link";
import { Alert, BackLink, ButtonLink, Card, Icon, PageHeader, TabNav } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { HistoryLoadResult } from "../../loaders/history.loader";
import type { ConsultationSummary } from "../../types";
import { formatDateTime, HISTORY_FILTERS, type HistoryFilterValue } from "../../ui/format";
import clinical from "../clinical/clinical.module.scss";
import { ConsultationStatusBadge } from "../clinical/ConsultationStatusBadge";
import { PageMessage } from "../clinical/PageMessage";
import { PatientClinicalHeaderCard } from "../clinical/PatientClinicalHeaderCard";
import styles from "./history.module.scss";

/** History URL with the filter and cursor as query parameters (defaults omitted). */
export function historyHref(patientId: string, filter: HistoryFilterValue, cursor?: string): string {
  const params = new URLSearchParams();
  if (filter !== "todas") params.set("estado", filter);
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  return query ? `${ROUTES.clinical.history(patientId)}?${query}` : ROUTES.clinical.history(patientId);
}

function HistoryEntry({ entry }: { entry: ConsultationSummary }) {
  const date = formatDateTime(entry.attendedAt);
  const titleId = `consulta-${entry.id}`;
  const notRecorded = <span className={clinical.muted}>Sin registrar</span>;
  return (
    <li>
      {/* The heading's link covers the whole card (::after), so the card is one tap target with a short accessible name. */}
      <Card as="article" padding="sm" aria-labelledby={titleId} className={styles.entry}>
        <div className={styles.item}>
          <div className={styles.itemHeader}>
            <h3 id={titleId} className={styles.itemDate}>
              <Link href={ROUTES.clinical.detail(entry.id)} className={styles.itemLink}>
                {/* The space stays outside the hidden span: trailing whitespace inside it is dropped from the accessible name. */}
                <span className={clinical.srOnly}>Consulta del</span> <time dateTime={entry.attendedAt.toISOString()}>{date}</time>
              </Link>
            </h3>
            <ConsultationStatusBadge status={entry.status} />
          </div>
          <p className={styles.reason}>
            <span className={clinical.srOnly}>Motivo: </span>
            {entry.chiefComplaintPreview ?? notRecorded}
          </p>
          <p className={styles.diagnosis}>
            <span className={clinical.muted}>Diagnóstico:</span> {entry.diagnosisPreview ?? notRecorded}
          </p>
          <div className={styles.itemFooter}>
            <span>
              <span className={clinical.srOnly}>Responsable: </span>
              {entry.veterinarian.name}
            </span>
            {/* Visual affordance only: the card's link already goes there. */}
            <span className={styles.cta} aria-hidden="true">
              Ver
              <Icon name="chevron-right" />
            </span>
          </div>
        </div>
      </Card>
    </li>
  );
}

const FILTER_EMPTY_TEXT: Record<HistoryFilterValue, string> = {
  todas: "Este paciente aún no tiene consultas registradas.",
  borradores: "Este paciente no tiene borradores pendientes.",
  cerradas: "Este paciente no tiene consultas cerradas.",
};

/**
 * Clinical history screen for every load result. Server component (links
 * only, no client JS): filters and pagination are plain URLs.
 */
export function ConsultationHistoryView({ result, patientId }: { result: HistoryLoadResult; patientId: string }) {
  const ok = result.kind === "ok" ? result : null;
  return (
    <main className={clinical.page}>
      {/* The expediente only opens for an active patient the user can read (the header is there). */}
      {ok?.patient?.active && <BackLink href={ROUTES.patientRecord(ok.patientId)}>Expediente de {ok.patient.name}</BackLink>}
      {ok?.patient && <PatientClinicalHeaderCard patient={ok.patient} />}
      <PageHeader
        title="Historial clínico"
        description="Consultas del paciente, de la más reciente a la más antigua."
        actions={
          ok?.canCreate ? (
            <ButtonLink href={ROUTES.clinical.newDraft(ok.patientId)} iconStart="plus">
              Nueva consulta
            </ButtonLink>
          ) : undefined
        }
      />
      <HistoryBody result={result} patientId={patientId} />
    </main>
  );
}

function HistoryBody({ result, patientId }: { result: HistoryLoadResult; patientId: string }) {
  switch (result.kind) {
    case "forbidden":
      return (
        <PageMessage
          urgent
          icon="⛔"
          title="Acceso denegado"
          message="No tienes permiso para ver los datos de este paciente."
          action={{ href: ROUTES.home, label: "Volver al inicio" }}
        />
      );
    case "patient-not-found":
      return (
        <PageMessage
          urgent
          icon="⚠"
          title="Paciente no encontrado"
          message="El paciente no existe o el enlace no es válido."
          action={{ href: ROUTES.home, label: "Volver al inicio" }}
        />
      );
    case "invalid-cursor":
      return (
        <PageMessage
          urgent
          icon="⚠"
          title="Enlace de paginación no válido"
          message="La página solicitada no corresponde a este historial o filtro."
          action={{ href: historyHref(result.patientId, result.filter), label: "Ir a la primera página" }}
        />
      );
    case "unexpected":
      return (
        <PageMessage
          urgent
          icon="✖"
          title="No se pudo cargar el historial"
          message="Ocurrió un error inesperado. Intenta de nuevo; si el problema continúa, avisa a la administración."
          action={{ href: ROUTES.clinical.history(patientId), label: "Reintentar" }}
        />
      );
    case "ok":
      return <HistoryContent result={result} />;
  }
}

function HistoryContent({ result }: { result: Extract<HistoryLoadResult, { kind: "ok" }> }) {
  const { patientId, patient, page, filter, cursor } = result;
  return (
    <>
      {patient && !patient.active && (
        <Alert tone="info">Paciente desactivado: puedes consultar su historial, pero no registrar consultas nuevas.</Alert>
      )}

      <TabNav
        label="Filtrar por estado"
        items={HISTORY_FILTERS.map((option) => ({
          href: historyHref(patientId, option.value),
          label: option.label,
          current: option.value === filter,
        }))}
      />

      <section aria-labelledby="historial-consultas">
        <h2 id="historial-consultas" className={clinical.srOnly}>
          Consultas
        </h2>
        {page.entries.length === 0 ? (
          <PageMessage title={cursor ? "No hay más consultas" : "Sin consultas"} message={FILTER_EMPTY_TEXT[filter]} />
        ) : (
          <ol className={styles.list}>
            {page.entries.map((entry) => (
              <HistoryEntry key={entry.id} entry={entry} />
            ))}
          </ol>
        )}
      </section>

      {(cursor || page.nextCursor) && (
        <nav aria-label="Paginación" className={styles.pagination}>
          {cursor ? (
            <ButtonLink href={historyHref(patientId, filter)} variant="ghost" size="sm" iconStart="arrow-left">
              Más recientes
            </ButtonLink>
          ) : (
            <span />
          )}
          {page.nextCursor && (
            <ButtonLink href={historyHref(patientId, filter, page.nextCursor)} variant="ghost" size="sm" iconEnd="arrow-right">
              Más antiguas
            </ButtonLink>
          )}
        </nav>
      )}
    </>
  );
}
