import Link from "next/link";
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
  return (
    <li className={styles.item}>
      <article aria-labelledby={titleId}>
        <div className={styles.itemHeader}>
          <h3 id={titleId}>
            <Link href={ROUTES.clinical.detail(entry.id)}>
              {/* The space stays outside the hidden span: trailing whitespace inside it is dropped from the accessible name. */}
              <span className={clinical.srOnly}>Consulta del</span> <time dateTime={entry.attendedAt.toISOString()}>{date}</time>
            </Link>
          </h3>
          <ConsultationStatusBadge status={entry.status} />
        </div>
        <dl className={styles.facts}>
          <dt>Responsable</dt>
          <dd>{entry.veterinarian.name}</dd>
          <dt>Motivo</dt>
          <dd>{entry.chiefComplaintPreview ?? <span className={clinical.muted}>Sin registrar</span>}</dd>
          <dt>Diagnóstico</dt>
          <dd>{entry.diagnosisPreview ?? <span className={clinical.muted}>Sin registrar</span>}</dd>
        </dl>
      </article>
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
  return (
    <main className={clinical.page}>
      <div className={clinical.heading}>
        <h1>Historial clínico</h1>
        <p className={clinical.muted}>Consultas del paciente, de la más reciente a la más antigua.</p>
      </div>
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
      {patient && <PatientClinicalHeaderCard patient={patient} />}
      {patient && !patient.active && (
        <p className={clinical.notice}>
          <span aria-hidden="true">ℹ</span>
          Paciente desactivado: puedes consultar su historial, pero no registrar consultas nuevas.
        </p>
      )}

      <div className={styles.toolbar}>
        <nav aria-label="Filtrar por estado" className={styles.filters}>
          {HISTORY_FILTERS.map((option) => (
            <Link key={option.value} href={historyHref(patientId, option.value)} aria-current={option.value === filter ? "page" : undefined}>
              {option.label}
            </Link>
          ))}
        </nav>
        {result.canCreate && (
          <Link href={ROUTES.clinical.newDraft(patientId)} className={clinical.primaryLink}>
            Nueva consulta
          </Link>
        )}
      </div>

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
          {cursor ? <Link href={historyHref(patientId, filter)}>← Más recientes</Link> : <span />}
          {page.nextCursor && <Link href={historyHref(patientId, filter, page.nextCursor)}>Más antiguas →</Link>}
        </nav>
      )}
    </>
  );
}
