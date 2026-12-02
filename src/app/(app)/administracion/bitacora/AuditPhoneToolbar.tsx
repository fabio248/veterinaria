"use client";

import { useRef, useState } from "react";
import { Button, ButtonLink, Dialog } from "@/components/ui";
import type { AuditSort } from "@/lib/audit/sort-url";
import type { AuditActorOption, AuditLogFilters } from "@/lib/audit/types";
import type { ActiveFilterChip } from "./active-filters";
import { AuditFilters } from "./AuditFilters";
import { AuditSortSheet } from "./AuditSortControls";
import styles from "./bitacora.module.scss";

type AuditPhoneToolbarProps = {
  filters: AuditLogFilters;
  sort: AuditSort;
  actors: readonly AuditActorOption[];
  entityTypes: readonly string[];
  /** The applied filters, each removable. */
  chips: readonly ActiveFilterChip[];
};

/**
 * Filters and sort on phones (Bitacora-movil): a «Filtros» chip opening the filter form in a
 * bottom sheet, the «Orden» chip, and one removable chip per applied filter. Hidden from the
 * tablet breakpoint up, where the filter card and the column headers take over.
 */
export function AuditPhoneToolbar({ filters, sort, actors, entityTypes, chips }: AuditPhoneToolbarProps) {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);

  return (
    <div className={styles["phone-toolbar"]}>
      <Button
        ref={openerRef}
        variant="secondary"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {chips.length > 0 ? `Filtros (${chips.length})` : "Filtros"}
      </Button>
      <AuditSortSheet sort={sort} filters={filters} />
      {chips.map((chip) => (
        <ButtonLink
          key={chip.key}
          href={chip.href}
          variant="secondary"
          size="sm"
          iconEnd="close"
          aria-label={`Quitar filtro ${chip.label}`}
        >
          {chip.label}
        </ButtonLink>
      ))}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Filtros"
        placement="sheet"
        dismissible
        returnFocusRef={openerRef}
      >
        <AuditFilters
          filters={filters}
          sort={sort}
          actors={actors}
          entityTypes={entityTypes}
          idPrefix="sheet-"
          appearance="plain"
        />
      </Dialog>
    </div>
  );
}
