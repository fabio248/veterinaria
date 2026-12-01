import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emulateModalDialog } from "@/test/modal-dialog";
import { activeFilterChips } from "./active-filters";
import { AuditPhoneToolbar } from "./AuditPhoneToolbar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const ACTORS = [{ id: "u1", name: "Admin Dev" }];
const SORT = { key: "action", direction: "asc" } as const;
const FILTERS = { actorId: "u1", from: "2026-12-01", cursor: "row-25" };

let dialog: ReturnType<typeof emulateModalDialog>;
beforeEach(() => {
  dialog = emulateModalDialog();
});
afterEach(() => dialog.restore());

function renderToolbar() {
  return render(
    <AuditPhoneToolbar
      filters={FILTERS}
      sort={SORT}
      actors={ACTORS}
      entityTypes={["Patient", "User"]}
      chips={activeFilterChips(FILTERS, SORT, ACTORS)}
    />,
  );
}

describe("Bitácora phone toolbar", () => {
  it("lists each applied filter as a removable chip", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Filtros (2)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Quitar filtro Usuario: Admin Dev" })).toHaveAttribute(
      "href",
      "/administracion/bitacora?from=2026-12-01&sort=action&dir=asc",
    );
    expect(screen.getByRole("link", { name: "Quitar filtro Desde 1 dic 2026" })).toHaveAttribute(
      "href",
      "/administracion/bitacora?actorId=u1&sort=action&dir=asc",
    );
    expect(screen.getByRole("button", { name: "Orden: Acción (creaciones primero)" })).toBeInTheDocument();
  });

  it("opens the filter form in a sheet, keeping the sort but not the cursor", async () => {
    const user = userEvent.setup();
    const { container } = renderToolbar();

    await user.click(screen.getByRole("button", { name: "Filtros (2)" }));
    const sheet = screen.getByRole("dialog", { name: "Filtros" });
    expect(within(sheet).getByRole("combobox", { name: "Usuario" })).toHaveValue("u1");
    expect(within(sheet).getByLabelText("Desde")).toHaveValue("2026-12-01");
    expect(within(sheet).getByLabelText("Desde")).toHaveAttribute("id", "sheet-from");

    const form = within(sheet).getByRole("form", { name: "Filtros" });
    const hidden = Object.fromEntries(
      Array.from(form.querySelectorAll<HTMLInputElement>('input[type="hidden"]'), (input) => [input.name, input.value]),
    );
    expect(hidden).toEqual({ sort: "action", dir: "asc" });
    expect(container.querySelector('input[name="cursor"]')).toBeNull();
  });
});
