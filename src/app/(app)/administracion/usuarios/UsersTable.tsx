"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  Avatar,
  Button,
  EmptyState,
  Field,
  SearchInput,
  SegmentedControl,
  SortableHeader,
  SortSheet,
  Table,
  sortRows,
  type SortField,
  type SortValue,
} from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import type { UserListItem } from "@/lib/users/types";
import {
  filterUsers,
  hasUserFilters,
  NO_USER_FILTERS,
  resultsSummary,
  USER_STATUS_OPTIONS,
  type UserFilters,
} from "./user-filters";
import { UserStatusBadge } from "./UserStatusBadge";
import styles from "./users.module.scss";

type UserSortKey = "name" | "email" | "role" | "status";

export const USER_SORT_FIELDS: readonly SortField<UserSortKey>[] = [
  { key: "name", label: "Nombre" },
  { key: "email", label: "Correo" },
  { key: "role", label: "Rol" },
  { key: "status", label: "Estado", directionLabels: { asc: "activos primero", desc: "inactivos primero" } },
];

/**
 * Active first: the order `listUsers` already returns (active, then name). The sort is stable,
 * so ties keep that order and this default leaves the rows exactly as loaded.
 */
export const DEFAULT_USER_SORT: SortValue<UserSortKey> = { key: "status", direction: "asc" };

function sortValue(user: UserListItem, key: UserSortKey) {
  switch (key) {
    case "name":
      return user.name;
    case "email":
      return user.email;
    case "role":
      return user.role.name;
    case "status":
      return user.active ? 0 : 1;
  }
}

export function sortUsers(users: readonly UserListItem[], sort: SortValue<UserSortKey>) {
  return sortRows(users, sort, sortValue);
}

type UsersTableProps = {
  users: UserListItem[];
  /** The viewer has `users:manage` (checked on the server): names link to the edit page. */
  canManage: boolean;
};

/**
 * The users list, filtered and sorted on the client over the rows already loaded: a search box
 * (name or email) and a status filter, then column headers on tablet and up, the «Orden» chip on
 * phones. Filtering keeps the current sort.
 */
export function UsersTable({ users, canManage }: UsersTableProps) {
  const [sort, setSort] = useState(DEFAULT_USER_SORT);
  const [filters, setFilters] = useState<UserFilters>(NO_USER_FILTERS);
  const searchRef = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => sortUsers(filterUsers(users, filters), sort), [users, filters, sort]);
  const filtered = hasUserFilters(filters);

  const clearFilters = () => {
    setFilters(NO_USER_FILTERS);
    searchRef.current?.focus();
  };

  return (
    <>
      <div className={styles.toolbar}>
        <Field label="Buscar usuario" hideLabel className={styles.toolbar__search}>
          <SearchInput
            ref={searchRef}
            size="md"
            placeholder="Nombre o correo"
            value={filters.query}
            onChange={(event) => setFilters({ ...filters, query: event.target.value })}
            onClear={() => {
              setFilters({ ...filters, query: "" });
              searchRef.current?.focus();
            }}
          />
        </Field>
        <SegmentedControl
          label="Filtrar por estado"
          appearance="segmented"
          options={USER_STATUS_OPTIONS}
          value={filters.status}
          onChange={(status) => setFilters({ ...filters, status })}
          className={styles.toolbar__status}
        />
      </div>

      <p role="status" className={styles["visually-hidden"]}>
        {filtered ? resultsSummary(rows.length, users.length) : ""}
      </p>

      {rows.length === 0 ? (
        <EmptyState
          icon="search"
          title="Ningún usuario coincide"
          description="Prueba con otro nombre o correo, o cambia el filtro de estado."
          action={
            <Button variant="secondary" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          }
        />
      ) : (
        <>
          <SortSheet fields={USER_SORT_FIELDS} value={sort} onChange={setSort} phoneOnly />
          <Table caption="Usuarios" captionHidden stackOnPhone>
            <thead role="rowgroup">
              <tr role="row">
                {USER_SORT_FIELDS.map((field) => (
                  <SortableHeader key={field.key} field={field} value={sort} onChange={setSort} />
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map((user) => (
                <tr key={user.id} role="row">
                  <td role="cell">
                    <span className={styles.person}>
                      <Avatar name={user.name} size="sm" />
                      {canManage ? (
                        <Link href={ROUTES.admin.user(user.id)} className={styles["name-link"]}>
                          {user.name}
                        </Link>
                      ) : (
                        <span className={styles.person__name}>{user.name}</span>
                      )}
                    </span>
                  </td>
                  <td role="cell" data-label="Correo" className={styles.secondary}>
                    {user.email}
                  </td>
                  <td role="cell" data-label="Rol">
                    {user.role.name}
                  </td>
                  <td role="cell" data-label="Estado">
                    <UserStatusBadge active={user.active} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </>
  );
}
