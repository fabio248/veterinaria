import { Table } from "@/components/ui";
import { formatChanges, type ChangeLabelContext } from "@/lib/audit/changes-format";
import type { AuditChanges } from "@/lib/audit/types";
import styles from "./bitacora.module.scss";

export type { FormLabels } from "@/lib/audit/changes-format";

export type ChangesDetailProps = ChangeLabelContext & { changes: AuditChanges };

/** The from → to diff of one audit row (labels and values from `formatChanges`, shared with the PDF). */
export function ChangesDetail({ changes, ...ctx }: ChangesDetailProps) {
  const rows = formatChanges(changes, ctx);
  if (rows.length === 0) return <p className={styles.muted}>Sin cambios de campos.</p>;

  return (
    <Table caption="Cambios" captionHidden density="compact" alignTop className={styles.changes}>
      <thead>
        <tr>
          <th scope="col">Campo</th>
          <th scope="col">Antes</th>
          <th scope="col">Después</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.field}>
            <th scope="row">{row.label}</th>
            <td>
              <pre>{row.before}</pre>
            </td>
            <td>
              <pre>{row.after}</pre>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
