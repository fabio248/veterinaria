import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { TextAreaField } from "./TextAreaField";
import { TextField } from "./TextField";
import { VitalSignField } from "./VitalSignField";

/** Controlled harness: the fields keep no state of their own. */
function Controlled({
  render: renderField,
  initial = "",
  spy,
}: {
  render: (props: { value: string; onChange: (value: string) => void }) => ReactNode;
  initial?: string;
  spy?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return renderField({
    value,
    onChange: (next: string) => {
      spy?.(next);
      setValue(next);
    },
  });
}

describe("TextField", () => {
  it("associates label, requirement and hint, and is controlled", async () => {
    const spy = vi.fn();
    render(
      <Controlled
        spy={spy}
        render={(p) => (
          <TextField id="chiefComplaint" label="Motivo de consulta" requirement="Obligatorio para cerrar" hint="Lo que refiere el propietario." {...p} />
        )}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Motivo de consulta" });
    expect(input).toHaveAccessibleDescription("Obligatorio para cerrar Lo que refiere el propietario.");
    expect(screen.getByText("Obligatorio para cerrar")).toBeInTheDocument();
    expect(input).not.toBeRequired(); // drafts may be incomplete
    expect(input).not.toHaveAttribute("aria-invalid");

    await userEvent.type(input, "Vómito");
    expect(input).toHaveValue("Vómito");
    expect(spy).toHaveBeenLastCalledWith("Vómito");
  });

  it("marks errors as invalid and describes the control with them", () => {
    render(<TextField id="chiefComplaint" label="Motivo de consulta" hint="Breve." errors={["Escribe el motivo de consulta para cerrarla."]} value="" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Motivo de consulta" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Breve. Escribe el motivo de consulta para cerrarla.");
  });

  it("generates unique ids when none is given", () => {
    render(
      <>
        <TextField label="Uno" hint="Ayuda uno" value="" onChange={() => {}} />
        <TextField label="Dos" hint="Ayuda dos" value="" onChange={() => {}} />
      </>,
    );
    const one = screen.getByRole("textbox", { name: "Uno" });
    const two = screen.getByRole("textbox", { name: "Dos" });
    expect(one.id).not.toBe(two.id);
    expect(one).toHaveAccessibleDescription("Ayuda uno");
    expect(two).toHaveAccessibleDescription("Ayuda dos");
  });

  it("can be disabled and respects maxLength", () => {
    render(<TextField label="Motivo" value="" onChange={() => {}} disabled maxLength={2000} />);
    const input = screen.getByRole("textbox", { name: "Motivo" });
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute("maxlength", "2000");
  });
});

describe("TextAreaField", () => {
  it("is a labelled, controlled multi-line field", async () => {
    render(<Controlled render={(p) => <TextAreaField id="subjective" label="S — Anamnesis" {...p} />} />);
    const area = screen.getByRole("textbox", { name: "S — Anamnesis" });
    expect(area.tagName).toBe("TEXTAREA");
    await userEvent.type(area, "Desde ayer{enter}sin apetito");
    expect(area).toHaveValue("Desde ayer\nsin apetito");
  });

  it("shows a character counter by characters, not UTF-16 units, when asked", () => {
    render(<TextAreaField id="plan" label="Plan" value="🐾ab" onChange={() => {}} maxLength={50000} showCount />);
    expect(screen.getByText("3 de 50,000 caracteres")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Plan" })).toHaveAccessibleDescription("3 de 50,000 caracteres");
  });

  it("has no counter by default and reports errors", () => {
    render(<TextAreaField id="plan" label="Plan" value="" onChange={() => {}} maxLength={10} errors={["Escribe el plan."]} />);
    expect(screen.queryByText(/caracteres/)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Plan" })).toHaveAttribute("aria-invalid", "true");
  });
});

describe("VitalSignField", () => {
  it("is a text input with the decimal keypad and an announced unit", () => {
    render(<VitalSignField id="temperatureC" label="Temperatura" unit="°C" unitName="grados Celsius" value="" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Temperatura" });
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAccessibleDescription("en grados Celsius");
    expect(screen.getByText("°C")).toHaveAttribute("aria-hidden", "true");
  });

  it("uses the numeric keypad for whole numbers", () => {
    render(<VitalSignField label="Fr. C." unit="lpm" unitName="latidos por minuto" integer value="" onChange={() => {}} />);
    expect(screen.getByRole("textbox", { name: "Fr. C." })).toHaveAttribute("inputmode", "numeric");
  });

  it.each(["38,5", "38.5", "38,", ""])("keeps the raw text %j as typed (parsed on the server, never blocked)", async (typed) => {
    const spy = vi.fn();
    render(<Controlled spy={spy} initial="x" render={(p) => <VitalSignField id="weightKg" label="Peso" unit="kg" unitName="kilogramos" {...p} />} />);
    const input = screen.getByRole("textbox", { name: "Peso" });
    await userEvent.clear(input);
    if (typed) await userEvent.type(input, typed);
    expect(input).toHaveValue(typed);
  });

  it("describes the control with unit, hint and the schema's error", () => {
    render(
      <VitalSignField id="weightKg" label="Peso" unit="kg" unitName="kilogramos" hint="Coma o punto decimal." errors={["El peso debe ser un número."]} value="cuatro" onChange={() => {}} />,
    );
    const input = screen.getByRole("textbox", { name: "Peso" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("en kilogramos Coma o punto decimal. El peso debe ser un número.");
  });

  it("names the control after its id, or after the generated id when there is none", () => {
    render(
      <>
        <VitalSignField id="weightKg" label="Peso" unit="kg" unitName="kilogramos" value="" onChange={() => {}} />
        <VitalSignField label="Temperatura" unit="°C" unitName="grados Celsius" value="" onChange={() => {}} />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Peso" })).toHaveAttribute("name", "weightKg");
    const temperature = screen.getByRole("textbox", { name: "Temperatura" });
    expect(temperature.getAttribute("name")).toBe(temperature.id);
    expect(temperature.id).not.toBe("");
  });

  it("is reachable with Tab in document order", async () => {
    render(
      <>
        <VitalSignField label="Peso" unit="kg" unitName="kilogramos" value="" onChange={() => {}} />
        <VitalSignField label="Temperatura" unit="°C" unitName="grados Celsius" value="" onChange={() => {}} />
      </>,
    );
    await userEvent.tab();
    expect(screen.getByRole("textbox", { name: "Peso" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("textbox", { name: "Temperatura" })).toHaveFocus();
  });
});
