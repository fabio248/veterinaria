import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { PhysicalExamStatus } from "../../constants";
import { PhysicalExamStatusField } from "./PhysicalExamStatusField";

function Harness({ initial = null, spy }: { initial?: PhysicalExamStatus | null; spy?: (v: PhysicalExamStatus | null) => void }) {
  const [value, setValue] = useState<PhysicalExamStatus | null>(initial);
  return (
    <>
      <PhysicalExamStatusField
        id="cardiovascular"
        legend="Cardiovascular"
        value={value}
        onChange={(next) => {
          spy?.(next);
          setValue(next);
        }}
      >
        <label htmlFor="cardiovascular-notes">Notas de Cardiovascular</label>
        <textarea id="cardiovascular-notes" />
      </PhysicalExamStatusField>
      <button type="button">Siguiente</button>
    </>
  );
}

describe("PhysicalExamStatusField", () => {
  it("is a labelled group of three text-labelled options with nothing preselected", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Cardiovascular" });
    expect(group.tagName).toBe("FIELDSET");
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.closest("label")?.textContent)).toEqual(["Normal", "Anormal", "No evaluado"]);
    for (const radio of radios) expect(radio).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Quitar selección" })).not.toBeInTheDocument();
  });

  it("selects with the mouse and reports the stored value", async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    await userEvent.click(screen.getByRole("radio", { name: "Normal" }));
    expect(screen.getByRole("radio", { name: "Normal" })).toBeChecked();
    expect(spy).toHaveBeenLastCalledWith("normal");
  });

  it("works with the keyboard: Tab enters the group, arrows move the selection", async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} initial="normal" />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Normal" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Anormal" })).toBeChecked();
    expect(spy).toHaveBeenLastCalledWith("abnormal");
  });

  it("reveals the abnormal details only while Anormal is selected", async () => {
    render(<Harness />);
    expect(screen.queryByRole("textbox", { name: "Notas de Cardiovascular" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Anormal" }));
    expect(screen.getByRole("textbox", { name: "Notas de Cardiovascular" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "No evaluado" }));
    expect(screen.queryByRole("textbox", { name: "Notas de Cardiovascular" })).not.toBeInTheDocument();
  });

  it("can return to 'not recorded' and keeps keyboard focus in the group", async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} initial="abnormal" />);
    const clear = screen.getByRole("button", { name: "Quitar selección" });
    expect(clear).toHaveAccessibleDescription("Cardiovascular");
    clear.focus();
    await userEvent.keyboard("{Enter}");
    expect(spy).toHaveBeenLastCalledWith(null);
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Quitar selección" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Normal" })).toHaveFocus();
  });

  it("disables every option and hides the clear action when disabled", () => {
    render(<PhysicalExamStatusField legend="Ojos" value="normal" onChange={() => {}} disabled />);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Quitar selección" })).not.toBeInTheDocument();
  });

  it("describes the group with its error (icon + text), without invalid ARIA on the radios", () => {
    render(<PhysicalExamStatusField legend="Ojos" value={null} onChange={() => {}} errors={["El estado de cada sistema debe ser normal, abnormal o not_evaluated."]} />);
    expect(screen.getByRole("group", { name: "Ojos" })).toHaveAccessibleDescription(
      "El estado de cada sistema debe ser normal, abnormal o not_evaluated.",
    );
    expect(screen.getByText(/El estado de cada sistema/).closest("p")!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // aria-invalid isn't supported by the radio role (jsx-a11y/role-supports-aria-props).
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toHaveAttribute("aria-invalid");
  });

  it("uses separate radio groups for separate systems", async () => {
    render(
      <>
        <PhysicalExamStatusField legend="Ojos" value={null} onChange={() => {}} />
        <PhysicalExamStatusField legend="Oídos" value={null} onChange={() => {}} />
      </>,
    );
    const [eyes, ears] = screen.getAllByRole("group");
    const nameOf = (group: HTMLElement) => group.querySelector("input")!.getAttribute("name");
    expect(nameOf(eyes)).not.toBe(nameOf(ears));
  });
});
