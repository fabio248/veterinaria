import { describe, expect, it } from "vitest";
import { activeFilterChips } from "./active-filters";

const ACTORS = [{ id: "u1", name: "Admin Dev" }];

describe("activeFilterChips", () => {
  it("is empty without filters", () => {
    expect(activeFilterChips({ cursor: "row-25" }, { key: "createdAt", direction: "desc" }, ACTORS)).toEqual([]);
  });

  it("names each filter and links to the view without it, keeping the sort and dropping the cursor", () => {
    const chips = activeFilterChips(
      { actorId: "u1", entityType: "Patient", from: "2026-12-01", cursor: "row-25" },
      { key: "action", direction: "asc" },
      ACTORS,
    );
    expect(chips).toEqual([
      {
        key: "actorId",
        label: "Usuario: Admin Dev",
        href: "/administracion/bitacora?entityType=Patient&from=2026-12-01&sort=action&dir=asc",
      },
      {
        key: "entityType",
        label: "Tipo: Paciente",
        href: "/administracion/bitacora?actorId=u1&from=2026-12-01&sort=action&dir=asc",
      },
      {
        key: "from",
        label: "Desde 1 dic 2026",
        href: "/administracion/bitacora?actorId=u1&entityType=Patient&sort=action&dir=asc",
      },
    ]);
  });

  it("keeps a chip for an actor that isn't in the list", () => {
    expect(activeFilterChips({ actorId: "gone" }, { key: "createdAt", direction: "desc" }, ACTORS)[0].label).toBe("Usuario: gone");
  });
});
