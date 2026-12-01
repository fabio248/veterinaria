import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/** Can is an async server component; replaced by a pass-through that records the permission. */
const can = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@/components/Can/Can", () => ({
  Can: ({ permission, children }: { permission: string; children: ReactNode }) => {
    can.permissions.push(permission);
    return <>{children}</>;
  },
}));

const { ClinicalHistoryLink } = await import("./ClinicalHistoryLink");
const { ClinicalErrorState, errorReference } = await import("./ClinicalErrorState");
const { LoadingState } = await import("./LoadingState");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";

describe("ClinicalHistoryLink (for the patients module)", () => {
  it("links to the patient's history behind consultations:read", () => {
    render(<ClinicalHistoryLink patientId={PATIENT} />);
    expect(screen.getByRole("link", { name: "Historial clínico" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    expect(can.permissions).toContain("consultations:read");
  });

  it("accepts a custom label", () => {
    render(<ClinicalHistoryLink patientId={PATIENT}>Ver consultas</ClinicalHistoryLink>);
    expect(screen.getByRole("link", { name: "Ver consultas" })).toBeInTheDocument();
  });
});

describe("ClinicalErrorState", () => {
  it("shows a generic alert with the digest, never the error message, and retries", async () => {
    const retry = vi.fn();
    const error = Object.assign(new Error("Diagnóstico: SECRETO"), { digest: "123456" });
    render(<ClinicalErrorState error={error} retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo mostrar esta pantalla");
    expect(screen.getByText("Referencia del error: 123456")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("SECRETO");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("omits the reference when there is no digest", () => {
    expect(errorReference(new Error("x"))).toBeNull();
    expect(errorReference("texto")).toBeNull();
    expect(errorReference(null)).toBeNull();
  });
});

describe("LoadingState", () => {
  it("announces loading once, politely, and marks the page busy", () => {
    render(<LoadingState label="Cargando historial clínico…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando historial clínico…");
    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "true");
  });
});
