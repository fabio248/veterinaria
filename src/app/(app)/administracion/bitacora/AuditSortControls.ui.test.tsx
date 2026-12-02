import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditSort } from "@/lib/audit/sort";
import { emulateModalDialog } from "@/test/modal-dialog";
import { AuditSortHeader, AuditSortSheet } from "./AuditSortControls";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** On page 2 of a filtered view: the cursor must not survive a sort change. */
const FILTERS = { entityType: "User", actorId: "u1", cursor: "row-25" };

/** jsdom ignores media queries: the phone-hidden header buttons are found with `hidden`. */
const HIDDEN = { hidden: true } as const;

function Headers({ sort }: { sort: AuditSort }) {
  return (
    <table role="table">
      <thead>
        <tr>
          <AuditSortHeader field="createdAt" sort={sort} filters={FILTERS} />
          <th scope="col">Usuario</th>
          <AuditSortHeader field="action" sort={sort} filters={FILTERS} />
          <AuditSortHeader field="entityType" sort={sort} filters={FILTERS} />
        </tr>
      </thead>
    </table>
  );
}

function headerButton(column: string) {
  return within(screen.getByRole("columnheader", { ...HIDDEN, name: column })).getByRole("button", HIDDEN);
}

let dialog: ReturnType<typeof emulateModalDialog>;

beforeEach(() => {
  router.push.mockReset();
  dialog = emulateModalDialog();
});

afterEach(() => dialog.restore());

describe("Bitácora sort headers", () => {
  it("marks today's order (newest first) on the date column", () => {
    render(<Headers sort={{ key: "createdAt", direction: "desc" }} />);
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Fecha y hora" })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Acción" })).not.toHaveAttribute("aria-sort");
    expect(screen.getByRole("columnheader", { ...HIDDEN, name: "Usuario" })).not.toHaveAttribute("aria-sort");
  });

  it("puts the new sort in the URL, keeping the filters and dropping the cursor", async () => {
    const user = userEvent.setup();
    render(<Headers sort={{ key: "createdAt", direction: "desc" }} />);

    expect(headerButton("Acción")).toHaveAttribute("aria-label", "Acción: ordenar creaciones primero");
    await user.click(headerButton("Acción"));
    expect(router.push).toHaveBeenLastCalledWith("/administracion/bitacora?actorId=u1&entityType=User&sort=action&dir=asc");

    await user.click(headerButton("Fecha y hora"));
    expect(router.push).toHaveBeenLastCalledWith(
      "/administracion/bitacora?actorId=u1&entityType=User&sort=createdAt&dir=asc",
    );
  });

  it("flips the active column, and going back to the default leaves sort out of the URL", async () => {
    const user = userEvent.setup();
    render(<Headers sort={{ key: "createdAt", direction: "asc" }} />);

    await user.click(headerButton("Fecha y hora"));
    expect(router.push).toHaveBeenLastCalledWith("/administracion/bitacora?actorId=u1&entityType=User");
  });
});

describe("Bitácora sort sheet (phones)", () => {
  it("shows the current order on the chip and navigates to the picked one", async () => {
    const user = userEvent.setup();
    render(<AuditSortSheet sort={{ key: "action", direction: "asc" }} filters={FILTERS} />);

    await user.click(screen.getByRole("button", { name: "Orden: Acción (creaciones primero)" }));
    await user.click(screen.getByRole("radio", { name: "Registro (agrupado por tipo, inverso)" }));
    expect(router.push).toHaveBeenLastCalledWith(
      "/administracion/bitacora?actorId=u1&entityType=User&sort=entityType&dir=desc",
    );
  });
});
