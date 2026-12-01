import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FieldError } from "./FieldError";
import { FormStatus } from "./FormStatus";

describe("FieldError", () => {
  it("renders nothing without messages", () => {
    const { container } = render(
      <>
        <FieldError id="a-error" />
        <FieldError id="b-error" messages={[]} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the messages as text with a decorative icon, under the given id", () => {
    render(<FieldError id="plan-error" messages={["Escribe el plan.", "Máximo 50 000 caracteres."]} />);
    const message = screen.getByText("Escribe el plan. Máximo 50 000 caracteres.");
    expect(message.closest("p")).toHaveAttribute("id", "plan-error");
    expect(message.closest("p")!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("FormStatus", () => {
  it("always renders the polite live region, even with no message", () => {
    render(<FormStatus status={null} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it.each(["info", "success", "warning"] as const)("announces a %s message politely, with icon and text", (tone) => {
    render(<FormStatus status={{ tone, message: "Borrador guardado a las 10:42." }} />);
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Borrador guardado a las 10:42.");
    expect(region.querySelector(`[data-tone="${tone}"] svg`)).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("inserts errors as an alert, with title, message and actions", () => {
    render(
      <FormStatus status={{ tone: "error", title: "Hay cambios más recientes", message: "Otra persona guardó cambios." }}>
        <button type="button">Cargar versión actual</button>
      </FormStatus>,
    );
    const alert = screen.getByRole("alert");
    // Never nested in the polite region (nested live regions get announced twice).
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("status")).not.toContainElement(alert);
    expect(alert).toHaveTextContent("Hay cambios más recientes");
    expect(alert).toHaveTextContent("Otra persona guardó cambios.");
    expect(alert.querySelector('[data-tone="error"] svg')).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
  });

  it("marks the tone for styling without relying on it for meaning", () => {
    render(<FormStatus status={{ tone: "warning", message: "Tienes cambios sin guardar." }} />);
    expect(screen.getByText("Tienes cambios sin guardar.").closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });
});
