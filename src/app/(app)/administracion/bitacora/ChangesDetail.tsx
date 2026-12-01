import { Table } from "@/components/ui";
import { fieldLabel } from "@/lib/audit/labels";
import type { AuditChanges } from "@/lib/audit/types";
import styles from "./bitacora.module.scss";

export type ChangesDetailProps = {
  changes: AuditChanges;
  /** Role id → name, so ROLE_CHANGE rows show names instead of ids. */
  roleNames: Map<string, string>;
};

function formatValue(field: string, value: unknown, roleNames: Map<string, string>): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "roleId" && typeof value === "string") return roleNames.get(value) ?? value;
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/** The from → to diff of one audit row. */
export function ChangesDetail({ changes, roleNames }: ChangesDetailProps) {
  const fields = Object.entries(changes);
  if (fields.length === 0) return <p className={styles.muted}>Sin cambios de campos.</p>;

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
        {fields.map(([field, { from, to }]) => (
          <tr key={field}>
            <th scope="row">{fieldLabel(field)}</th>
            <td>
              <pre>{formatValue(field, from, roleNames)}</pre>
            </td>
            <td>
              <pre>{formatValue(field, to, roleNames)}</pre>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
