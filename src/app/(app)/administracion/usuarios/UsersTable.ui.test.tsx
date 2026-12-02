import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import type { UserListItem } from "@/lib/users/types";
import { filterUsers, usersSummary } from "./user-filters";
import { DEFAULT_USER_SORT, sortUsers, UsersTable } from "./UsersTable";

/** In the order `listUsers` returns them: active first, then by name. */
const USERS: UserListItem[] = [
  { id: "u1", name: "Admin Dev", email: "zeta@example.com", active: true, role: { name: "Administración" } },
  { id: "u2", name: "Médico Dev", email: "beta@example.com", active: true, role: { name: "Médico veterinario" } },
  { id: "u3", name: "Óscar Dev", email: "alfa@example.com", active: true, role: { name: "Administración" } },
  { id: "u4", name: "Bruno Dev", email: "gamma@example.com", active: false, role: { name: "Médico veterinario" } },
];

/**
 * jsdom doesn't evaluate media queries: on a phone the header buttons are hidden and the chip
 * shows, so queries include hidden elements.
 */
const HIDDEN = { hidden: true } as const;

/**
 * The phone-hidden header buttons have no computed name in jsdom (hidden elements don't), so find
 * them through their column and check the label they carry.
 */
function headerButton(column: string, label: string) {
  const button = within(screen.getByRole("columnheader", { ...HIDDEN, name: column })).getByRole("button", HIDDEN);
  expect(button).toHaveAttribute("aria-label", label);
  return button;
}

/** The name in each row's first cell (the avatar's initials are aria-hidden, so left out). */
function names() {
  return within(screen.getAllByRole("rowgroup", HIDDEN)[1])
    .getAllByRole("row", HIDDEN)
    .map((row) => {
      const cell = within(row).getAllByRole("cell", HIDDEN)[0];
      return Array.from(cell.querySelectorAll(":scope > span > :not([aria-hidden])"), (node) => node.textContent).join("");
    });
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("sortUsers", () => {
  it("leaves the loaded order untouched by default", () => {
    expect(sortUsers(USERS, DEFAULT_USER_SORT)).toEqual(USERS);
  });

  it("sorts by role with ties in the loaded order, in both directions", () => {
    const ids = (sorted: UserListItem[]) => sorted.map((user) => user.id);
    expect(ids(sortUsers(USERS, { key: "role", direction: "asc" }))).toEqual(["u1", "u3", "u2", "u4"]);
    expect(ids(sortUsers(USERS, { key: "role", direction: "desc" }))).toEqual(["u2", "u4", "u1", "u3"]);
  });
});

describe("UsersTable", () => {
  it("starts in the loaded order, sorted by status", () => {
    render(<UsersTable users={USERS} canManage />);
    expect(names()).toEqual(["Admin Dev", "Médico Dev", "Óscar Dev", "Bruno Dev"]);
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Estado" })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("button", { name: "Orden: Estado (activos primero)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { ...HIDDEN, name: "Admin Dev" })).toHaveAttribute("href", "/administracion/usuarios/u1");
  });

  it("sorts by name (Spanish collation) and email from the column headers", async () => {
    const user = userEvent.setup();
    render(<UsersTable users={USERS} canManage={false} />);

    await user.click(headerButton("Nombre", "Nombre: ordenar A–Z"));
    expect(names()).toEqual(["Admin Dev", "Bruno Dev", "Médico Dev", "Óscar Dev"]);
    await user.click(headerButton("Nombre", "Nombre: ordenar Z–A"));
    expect(names()).toEqual(["Óscar Dev", "Médico Dev", "Bruno Dev", "Admin Dev"]);

    await user.click(headerButton("Correo", "Correo: ordenar A–Z"));
    expect(names()).toEqual(["Óscar Dev", "Médico Dev", "Bruno Dev", "Admin Dev"]);
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Correo" })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.queryByRole("link", HIDDEN)).not.toBeInTheDocument();
  });

  it("shares one sort between the sheet and the headers", async () => {
    const user = userEvent.setup();
    render(<UsersTable users={USERS} canManage />);

    await user.click(screen.getByRole("button", { name: "Orden: Estado (activos primero)" }));
    await user.click(screen.getByRole("radio", { name: "Estado (inactivos primero)" }));
    expect(names()).toEqual(["Bruno Dev", "Admin Dev", "Médico Dev", "Óscar Dev"]);
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Estado" })).toHaveAttribute("aria-sort", "descending");
  });
});

describe("filterUsers", () => {
  it("matches name or email ignoring accents and case, and filters by status", () => {
    const ids = (users: UserListItem[]) => users.map((user) => user.id);
    expect(ids(filterUsers(USERS, { query: "medico", status: "all" }))).toEqual(["u2"]);
    expect(ids(filterUsers(USERS, { query: "OSCAR", status: "all" }))).toEqual(["u3"]);
    expect(ids(filterUsers(USERS, { query: "gamma@", status: "all" }))).toEqual(["u4"]);
    expect(ids(filterUsers(USERS, { query: "  ", status: "inactive" }))).toEqual(["u4"]);
    expect(ids(filterUsers(USERS, { query: "dev", status: "active" }))).toEqual(["u1", "u2", "u3"]);
  });

  it("summarizes the totals for the count line", () => {
    expect(usersSummary(USERS)).toBe("4 usuarios · 3 activos");
    expect(usersSummary([{ active: true }])).toBe("1 usuario · 1 activo");
  });
});

describe("UsersTable search and status filter", () => {
  it("filters by name or email as you type, keeping the sort", async () => {
    const user = userEvent.setup();
    render(<UsersTable users={USERS} canManage />);

    await user.click(headerButton("Nombre", "Nombre: ordenar A–Z"));
    await user.click(headerButton("Nombre", "Nombre: ordenar Z–A"));
    await user.type(screen.getByRole("searchbox", { name: "Buscar usuario" }), "a");
    // «a» is in every name or email: all four rows stay, still Z–A.
    expect(names()).toEqual(["Óscar Dev", "Médico Dev", "Bruno Dev", "Admin Dev"]);

    await user.clear(screen.getByRole("searchbox", { name: "Buscar usuario" }));
    await user.type(screen.getByRole("searchbox", { name: "Buscar usuario" }), "MÉDICO");
    expect(names()).toEqual(["Médico Dev"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 de 4 usuarios");

    await user.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(names()).toHaveLength(4);
    expect(screen.getByRole("searchbox", { name: "Buscar usuario" })).toHaveFocus();
  });

  it("filters by status with pressed toggle buttons, not color alone", async () => {
    const user = userEvent.setup();
    render(<UsersTable users={USERS} canManage />);
    const group = screen.getByRole("group", { name: "Filtrar por estado" });

    expect(within(group).getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(group).getByRole("button", { name: "Inactivos" }));
    expect(within(group).getByRole("button", { name: "Inactivos" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "false");
    expect(names()).toEqual(["Bruno Dev"]);

    await user.click(within(group).getByRole("button", { name: "Activos" }));
    expect(names()).toEqual(["Admin Dev", "Médico Dev", "Óscar Dev"]);
  });

  it("shows an empty state when nothing matches, and clears the filters from it", async () => {
    const user = userEvent.setup();
    render(<UsersTable users={USERS} canManage />);

    await user.click(screen.getByRole("button", { name: "Inactivos" }));
    await user.type(screen.getByRole("searchbox", { name: "Buscar usuario" }), "admin");
    expect(screen.getByRole("heading", { name: "Ningún usuario coincide" })).toBeInTheDocument();
    expect(screen.queryByRole("table", HIDDEN)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 de 4 usuarios");

    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(names()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("searchbox", { name: "Buscar usuario" })).toHaveValue("");
    expect(screen.getByRole("searchbox", { name: "Buscar usuario" })).toHaveFocus();
  });
});
