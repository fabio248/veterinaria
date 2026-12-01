import { normalizeText } from "@/lib/text/normalize";
import type { UserListItem } from "@/lib/users/types";

export type UserStatusFilter = "all" | "active" | "inactive";

export const USER_STATUS_OPTIONS: readonly { value: UserStatusFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
];

export type UserFilters = { query: string; status: UserStatusFilter };

export const NO_USER_FILTERS: UserFilters = { query: "", status: "all" };

export function hasUserFilters(filters: UserFilters): boolean {
  return normalizeText(filters.query) !== "" || filters.status !== "all";
}

/**
 * The users matching the search box (name or email; accents, case and punctuation ignored, so
 * «medico» finds «Médico Dev») and the status filter. Keeps the incoming order.
 */
export function filterUsers(users: readonly UserListItem[], { query, status }: UserFilters): UserListItem[] {
  const needle = normalizeText(query);
  return users.filter((user) => {
    if (status === "active" && !user.active) return false;
    if (status === "inactive" && user.active) return false;
    if (!needle) return true;
    return normalizeText(user.name).includes(needle) || normalizeText(user.email).includes(needle);
  });
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** «3 usuarios · 2 activos»: the count line under the title. */
export function usersSummary(users: readonly Pick<UserListItem, "active">[]): string {
  const active = users.filter((user) => user.active).length;
  return `${plural(users.length, "usuario", "usuarios")} · ${plural(active, "activo", "activos")}`;
}

/** Announced (politely) while a filter is on: how many rows are left. */
export function resultsSummary(shown: number, total: number): string {
  return shown === total ? plural(total, "usuario", "usuarios") : `${shown} de ${plural(total, "usuario", "usuarios")}`;
}
