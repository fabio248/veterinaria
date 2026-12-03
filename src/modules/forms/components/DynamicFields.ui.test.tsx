import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { FIELD_TYPE } from "../constants";
import type { FormDefinitionV1 } from "../definition/schema";
import type { UiValues } from "../definition/ui-values";
import { DynamicFields } from "./DynamicFields";

const definition: FormDefinitionV1 = {
  schemaVersion: 1,
  sections: [
    {
      key: "examenes",
      title: "Exámenes",
      fields: [
        {
          key: "examenes",
          type: FIELD_TYPE.MULTISELECT,
          label: "Exámenes realizados",
          required: true,
          allowOther: true,
          options: [
            { key: "heces", label: "Heces" },
            { key: "orina", label: "Orina" },
            { key: "no", label: "No se realizó", exclusive: true },
          ],
        },
        { key: "ref", type: FIELD_TYPE.BOOLEAN, label: "¿Requirió referencia?", required: false, detailWhenYes: { label: "Especifique" } },
        { key: "mucosas", type: FIELD_TYPE.SELECT, label: "Mucosas", required: false, options: [{ key: "rosadas", label: "Rosadas" }, { key: "palidas", label: "Pálidas" }] },
        { key: "tllc", type: FIELD_TYPE.NUMBER, label: "T.LL.C", required: false, unit: "s", quickPicks: [1, 2, 3] },
      ],
    },
  ],
};

function Harness({ onValues }: { onValues: (values: UiValues) => void }) {
  const [values, setValues] = useState<UiValues>({});
  return (
    <DynamicFields
      definition={definition}
      values={values}
      onChange={(key, value) =>
        setValues((current) => {
          const next = { ...current, [key]: value };
          onValues(next);
          return next;
        })
      }
      errors={{ "fieldValues.mucosas": ["Elige una opción."] }}
      idPrefix="t"
      requiredLabel="Necesario para cerrar"
    />
  );
}

describe("DynamicFields", () => {
  it("renders sections with counts, required text and field errors", () => {
    render(<Harness onValues={() => {}} />);
    expect(screen.getByRole("heading", { name: "Exámenes" })).toBeInTheDocument();
    expect(screen.getByText("0 de 4 registradas · revisar")).toBeInTheDocument();
    expect(screen.getByText("Necesario para cerrar")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Mucosas/ })).toHaveAccessibleDescription(/Elige una opción/);
  });

  it("an exclusive option clears the others, and another option clears it", async () => {
    let latest: UiValues = {};
    render(<Harness onValues={(values) => (latest = values)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Heces" }));
    await user.click(screen.getByRole("checkbox", { name: "Orina" }));
    expect(latest.examenes).toEqual(["heces", "orina"]);
    await user.click(screen.getByRole("checkbox", { name: "No se realizó" }));
    expect(latest.examenes).toEqual(["no"]);
    await user.click(screen.getByRole("checkbox", { name: "Heces" }));
    expect(latest.examenes).toEqual(["heces"]);
    await user.click(screen.getByRole("checkbox", { name: "Otro" }));
    await user.type(screen.getByLabelText("Especifique «Otro»"), "Biopsia");
    expect(latest.examenes).toEqual({ selected: ["heces"], other: "Biopsia" });
  });

  it("Sí asks for the detail; answers can be cleared; quick picks fill numbers", async () => {
    let latest: UiValues = {};
    render(<Harness onValues={(values) => (latest = values)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "Sí" }));
    await user.type(screen.getByLabelText("Especifique"), "Clínica X");
    expect(latest.ref).toEqual({ value: true, detail: "Clínica X" });
    await user.click(screen.getAllByRole("button", { name: "Borrar respuesta" })[0]);
    expect(latest.ref).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "2 s" }));
    expect(latest.tllc).toBe("2");
    expect(screen.getByRole("button", { name: "2 s" })).toHaveAttribute("aria-pressed", "true");
  });
});
