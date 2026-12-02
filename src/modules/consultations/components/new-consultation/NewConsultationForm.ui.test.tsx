/**
 * The creation flow: the real form, hook and payload model; the server action
 * and the router are mocked.
 */
import { act, screen, within } from "@testing-library/react";
// Every render gets a fresh QueryClient: the forms and record actions write through useMutation.
import { renderWithQueryClient as render } from "@/test/query-client";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsultationActionResult, ConsultationWriteReceipt } from "../../actions/action-result";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const action = vi.hoisted(() => ({ create: vi.fn(), createClosed: vi.fn() }));
vi.mock("../../actions/consultation.actions", () => ({
  createConsultationDraftAction: action.create,
  createClosedConsultationAction: action.createClosed,
}));

/**
 * next/link as a plain anchor that, like the real one (link.js: onClick, then
 * `if (e.defaultPrevented) return`), navigates only when onClick didn't cancel.
 * Navigations are recorded instead of letting jsdom follow the href.
 */
const navigation = vi.hoisted(() => ({ visited: [] as string[] }));
vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...rest }: React.ComponentProps<"a"> & { href: string }) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) navigation.visited.push(href);
        event.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));

const { NewConsultationForm } = await import("./NewConsultationForm");
/** The same mocked next/link, used to render the app shell's header next to the form. */
const { default: Link } = await import("next/link");

const PATIENT = "3f1c2b9e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const CREATED = "9b2d7e10-5c3a-4e8f-a1b2-c3d4e5f60718";

type Result = ConsultationActionResult<ConsultationWriteReceipt>;

function created(viewRefreshed = true): Result {
  return { ok: true, viewRefreshed, data: { id: CREATED, patientId: PATIENT, status: "DRAFT", version: 1, savedAt: "2026-11-15T16:42:00.000Z" } };
}

/** A promise the test resolves or rejects when it wants. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const saveButton = () => screen.getByRole("button", { name: /Guardar borrador|Guardando…|Borrador creado/ });
const textbox = (name: string) => screen.getByRole("textbox", { name });

/** Dispatches beforeunload and reports whether the page asked to confirm. */
function unloadIsBlocked(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  navigation.visited = [];
  action.create.mockResolvedValue(created());
  action.createClosed.mockResolvedValue({
    ok: true,
    viewRefreshed: true,
    data: { id: CREATED, patientId: PATIENT, status: "CLOSED", version: 1, savedAt: "2026-11-15T16:42:00.000Z" },
  } satisfies Result);
});

const HISTORY = `/consultas/paciente/${PATIENT}`;
const cancelLink = () => screen.getByRole("link", { name: "Cancelar" });
const backLink = () => screen.getByRole("link", { name: "Historial clínico" });

describe("leaving through this screen's links", () => {
  it.each([
    ["Cancelar", cancelLink],
    ["Historial clínico", backLink],
  ])("%s without changes: leaves without asking", async (_label, link) => {
    const confirm = vi.spyOn(window, "confirm");
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(link());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([HISTORY]);
  });

  it.each([
    ["Cancelar", cancelLink],
    ["Historial clínico", backLink],
  ])("%s with changes, rejected: stays and keeps the form", async (_label, link) => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(link());
    expect(confirm).toHaveBeenCalledWith("Tienes cambios sin guardar. ¿Salir y descartarlos?");
    expect(navigation.visited).toEqual([]);
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
  });

  it.each([
    ["Cancelar", cancelLink],
    ["Historial clínico", backLink],
  ])("%s with changes, accepted: leaves", async (_label, link) => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(link());
    expect(navigation.visited).toEqual([HISTORY]);
  });

  it("while saving, asks before leaving even with an empty form", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    await userEvent.click(cancelLink());
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Se está guardando el borrador/));
    expect(navigation.visited).toEqual([]);
    await act(async () => pending.resolve(created()));
  });

  it("after an uncertain result, the history stays reachable but asks before discarding the data", async () => {
    action.create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());

    const historyLink = screen.getByRole("link", { name: "Ir al historial del paciente" });
    await userEvent.click(historyLink);
    expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/no se han confirmado y se descartarán/));
    expect(navigation.visited).toEqual([]);
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");

    await userEvent.click(historyLink);
    expect(navigation.visited).toEqual([HISTORY]);
  });

  it("after a confirmed creation, leaves without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole("link", { name: "Volver al historial" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([HISTORY]);
  });
});

describe("rendering", () => {
  it("renders the shared form, the save button and a way back", () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    expect(screen.getByRole("region", { name: "Motivo y notas SOAP" })).toBeInTheDocument();
    expect(saveButton()).toHaveTextContent("Guardar borrador");
    expect(saveButton()).toBeEnabled();
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
  });

  it("never autosaves: typing in many fields calls nothing", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.type(textbox("P — Plan"), "Dieta");
    await userEvent.type(textbox("Peso"), "4,2");
    await userEvent.tab();
    expect(action.create).not.toHaveBeenCalled();
  });
});

describe("creating", () => {
  it("creates an empty draft (nothing is required to save)", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(action.create).toHaveBeenCalledWith({ patientId: PATIENT });
  });

  it("creates a partial draft with only the filled fields, decimals as typed for the server to normalize", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.type(textbox("Peso"), "4,2");
    await userEvent.click(saveButton());
    expect(action.create).toHaveBeenCalledTimes(1);
    const [input] = action.create.mock.calls[0];
    expect(input).toEqual({ patientId: PATIENT, chiefComplaint: "Vómito", weightKg: "4,2" });
    for (const key of ["veterinarianId", "createdById", "updatedById", "status", "closedAt", "attendedAt", "version", "id"]) {
      expect(input).not.toHaveProperty(key);
    }
  });

  it("G-4: one SOAP field, a decimal weight and one exam system with status and findings: exactly those, in one call", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("P — Plan"), "Dieta blanda 3 días");
    await userEvent.type(textbox("Peso"), "4,5");
    await userEvent.click(within(screen.getByRole("group", { name: "Oídos" })).getByRole("radio", { name: "Anormal" }));
    await userEvent.type(textbox("Hallazgos — Oídos"), "Otitis externa");
    await userEvent.click(saveButton());

    expect(action.create).toHaveBeenCalledTimes(1);
    expect(action.create.mock.calls[0][0]).toStrictEqual({
      patientId: PATIENT,
      plan: "Dieta blanda 3 días",
      weightKg: "4,5",
      physicalExam: { oidos: { status: "abnormal", notes: "Otitis externa" } },
    });
  });

  it("navigates to the new consultation's detail with the server's id", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(router.push).toHaveBeenCalledWith(`/consultas/${CREATED}`);
    expect(screen.getByRole("status")).toHaveTextContent("Borrador creado a las");
    expect(saveButton()).toHaveTextContent("Borrador creado");
    expect(saveButton()).toBeDisabled();
  });

  it("treats viewRefreshed: false as a confirmed creation", async () => {
    action.create.mockResolvedValue(created(false));
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(router.push).toHaveBeenCalledWith(`/consultas/${CREATED}`);
    expect(screen.getByRole("status")).toHaveTextContent("Los cambios están guardados");
    expect(saveButton()).toBeDisabled();
  });

  it("never creates again after a confirmed creation, even if navigation fails", async () => {
    router.push.mockImplementationOnce(() => {
      throw new Error("navigation failed");
    });
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(screen.getByRole("link", { name: "Ver la consulta creada" })).toHaveAttribute("href", `/consultas/${CREATED}`);

    act(() => saveButton().closest("form")!.requestSubmit());
    expect(action.create).toHaveBeenCalledTimes(1);
  });
});

describe("double submission", () => {
  it("a double click sends one request; while pending the button and fields are disabled and saving is shown", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");

    await userEvent.dblClick(saveButton());
    expect(action.create).toHaveBeenCalledTimes(1);
    expect(saveButton()).toHaveTextContent("Guardando…");
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Guardando…");
    expect(textbox("Motivo de consulta")).toBeDisabled();

    // Enter can't start another creation either.
    act(() => saveButton().closest("form")!.requestSubmit());
    expect(action.create).toHaveBeenCalledTimes(1);

    await act(async () => pending.resolve(created()));
    expect(action.create).toHaveBeenCalledTimes(1);
  });

  it("two submissions in the same tick still send one request (synchronous guard)", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    render(<NewConsultationForm patientId={PATIENT} />);
    const formElement = saveButton().closest("form")!;
    act(() => {
      formElement.requestSubmit();
      formElement.requestSubmit();
    });
    // The guard is synchronous; the request starts a microtask later (useMutation). One request, still.
    await vi.waitFor(() => expect(action.create).toHaveBeenCalledTimes(1));
    await act(async () => pending.resolve(created()));
    expect(action.create).toHaveBeenCalledTimes(1);
  });
});

describe("failures", () => {
  it("validation: keeps every value, shows the field message and allows saving again", async () => {
    action.create.mockResolvedValueOnce({
      ok: false,
      code: "INVALID_INPUT",
      message: "Revisa los campos marcados.",
      fieldErrors: { weightKg: ["El peso debe ser un número."] },
      formErrors: [],
    });
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.type(textbox("Peso"), ",");
    await userEvent.click(saveButton());

    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
    expect(textbox("Peso")).toHaveValue(",");
    expect(textbox("Peso")).toHaveAccessibleDescription(/El peso debe ser un número\./);
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa los campos marcados.");
    expect(router.push).not.toHaveBeenCalled();

    expect(saveButton()).toBeEnabled();
    await userEvent.clear(textbox("Peso"));
    await userEvent.type(textbox("Peso"), "4.2");
    await userEvent.click(saveButton());
    expect(action.create).toHaveBeenCalledTimes(2);
  });

  it("UNEXPECTED is treated as uncertain (a COMMIT may have succeeded): data kept, blocked, no second write", async () => {
    action.create.mockResolvedValueOnce({ ok: false, code: "UNEXPECTED", message: "No se pudo completar la operación. Intenta de nuevo." });
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.type(textbox("P — Plan"), "Dieta");
    await userEvent.click(saveButton());

    // Never "try again": the uncertain message replaces the generic one.
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No se pudo confirmar el resultado");
    expect(status).toHaveTextContent("no sabemos si la consulta se creó");
    expect(screen.queryByText(/Intenta de nuevo/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
    expect(textbox("P — Plan")).toHaveValue("Dieta");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ir al historial del paciente" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);

    await userEvent.click(saveButton());
    act(() => saveButton().closest("form")!.requestSubmit());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(action.create).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("validation stays retryable (it is a confirmed rejection before any write)", async () => {
    action.create.mockResolvedValueOnce({
      ok: false,
      code: "INVALID_INPUT",
      message: "Revisa los campos marcados.",
      fieldErrors: { plan: ["El plan admite como máximo 50,000 caracteres."] },
      formErrors: [],
    });
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(saveButton()).toBeEnabled();
  });

  it.each([
    ["FORBIDDEN", "No tienes permiso para realizar esta acción con consultas."],
    ["PATIENT_NOT_FOUND", "El paciente no existe."],
    ["PATIENT_INACTIVE", "El paciente está desactivado; no se pueden registrar consultas nuevas."],
  ] as const)("%s: shows the message, blocks saving and offers the history", async (code, message) => {
    action.create.mockResolvedValueOnce({ ok: false, code, message });
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ir al historial del paciente" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");

    act(() => saveButton().closest("form")!.requestSubmit());
    expect(action.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["NOT_FOUND", { ok: false, code: "NOT_FOUND", message: "La consulta no existe." }],
    ["DEACTIVATED", { ok: false, code: "DEACTIVATED", message: "La consulta está desactivada y no se puede modificar." }],
    ["CLOSED", { ok: false, code: "CLOSED", message: "La consulta está cerrada y es de solo lectura." }],
    [
      "STALE_VERSION",
      {
        ok: false,
        code: "STALE_VERSION",
        message: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
        expectedVersion: 0,
        currentVersion: 1,
      },
    ],
  ] as const)("G-1: %s can't come from a create: blocked (never a dead enabled button), data kept, no second write", async (_code, failure) => {
    action.create.mockResolvedValueOnce(failure as Result);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());

    // A creation-specific message instead of the domain text about editing an existing consultation.
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No se pudo crear el borrador");
    expect(alert).toHaveTextContent("El servidor rechazó la creación");
    expect(screen.queryByText(failure.message, { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByText(/Borrador creado/)).not.toBeInTheDocument();

    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveTextContent("Guardar borrador");
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
    expect(screen.getByRole("link", { name: "Ir al historial del paciente" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    expect(router.push).not.toHaveBeenCalled();

    await userEvent.click(saveButton());
    act(() => saveButton().closest("form")!.requestSubmit());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(action.create).toHaveBeenCalledTimes(1);
  });

  it("uncertain result (no response): says it can't confirm, never claims failure, never retries, keeps the data", async () => {
    action.create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No se pudo confirmar el resultado");
    expect(status).toHaveTextContent("no sabemos si la consulta se creó");
    expect(status).not.toHaveTextContent(/falló|error/i);
    expect(screen.getByRole("link", { name: "Ir al historial del paciente" })).toHaveAttribute("href", `/consultas/paciente/${PATIENT}`);
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
    expect(saveButton()).toBeDisabled();
    expect(router.push).not.toHaveBeenCalled();

    act(() => saveButton().closest("form")!.requestSubmit());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(action.create).toHaveBeenCalledTimes(1);
  });
});

describe("unsaved changes warning", () => {
  it("warns only with unsaved changes, and stops once the creation is confirmed", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    expect(unloadIsBlocked()).toBe(false);

    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    expect(unloadIsBlocked()).toBe(true);

    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(false);
  });

  it("keeps warning after an uncertain result (the data may be lost)", async () => {
    action.create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);
  });

  it("G-3: warns while an empty form is being saved, and stops once the creation is confirmed", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    render(<NewConsultationForm patientId={PATIENT} />);
    expect(unloadIsBlocked()).toBe(false);

    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);

    await act(async () => pending.resolve(created()));
    expect(unloadIsBlocked()).toBe(false);
  });

  it("G-3: warns while a filled form is being saved, and stops once the creation is confirmed", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");

    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);

    await act(async () => pending.resolve(created(false)));
    expect(unloadIsBlocked()).toBe(false);
  });

  it("G-3: an empty form stops warning once a validation rejection brings it back to idle", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);

    await act(async () => pending.resolve({ ok: false, code: "INVALID_INPUT", message: "Revisa los campos marcados.", fieldErrors: {}, formErrors: [] }));
    expect(saveButton()).toBeEnabled();
    expect(unloadIsBlocked()).toBe(false);
  });

  it("G-3: removes the listener when the form unmounts while a save is pending", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    const { unmount } = render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);

    unmount();
    expect(unloadIsBlocked()).toBe(false);
    await act(async () => pending.resolve(created()));
  });

  it("removes the listener when the form unmounts", async () => {
    const { unmount } = render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    unmount();
    expect(unloadIsBlocked()).toBe(false);
  });
});

/**
 * MANUAL-BUG-01: links outside this screen (the app shell's header, menu or
 * brand) must ask too. The header is rendered as a sibling of the form with the
 * same (mocked) next/link the shell uses.
 */
describe("leaving through the app shell's links (MANUAL-BUG-01)", () => {
  const QUEUE = "/cola";
  const renderWithHeader = () =>
    render(
      <>
        <nav aria-label="Navegación principal">
          <Link href={QUEUE}>Cola</Link>
        </nav>
        <NewConsultationForm patientId={PATIENT} />
      </>,
    );
  const headerLink = () => screen.getByRole("link", { name: "Cola" });

  it("clean form: the header navigates without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await userEvent.click(headerLink());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([QUEUE]);
  });

  it("unsaved changes, cancelled: stays, keeps the values and still warns on reload / close", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith("Tienes cambios sin guardar. ¿Salir y descartarlos?");
    expect(navigation.visited).toEqual([]);
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");
    expect(unloadIsBlocked()).toBe(true);
  });

  it("unsaved changes, confirmed: leaves (the local values are discarded)", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(navigation.visited).toEqual([QUEUE]);
  });

  it("this screen's own links still ask exactly once", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(cancelLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(navigation.visited).toEqual([]);
  });

  it("while saving, the header asks even with an empty form", async () => {
    const pending = deferred<Result>();
    action.create.mockReturnValue(pending.promise);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await userEvent.click(saveButton());
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Se está guardando el borrador/));
    expect(navigation.visited).toEqual([]);
    await act(async () => pending.resolve(created()));
  });

  it("after a confirmed creation, the header navigates without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(saveButton());
    await userEvent.click(headerLink());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([QUEUE]);
  });

  it("modified clicks (new tab or window) are left alone", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    const user = userEvent.setup();
    await user.keyboard("{Control>}");
    await user.click(headerLink());
    await user.keyboard("{/Control}");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("stops guarding the header once the form unmounts", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { rerender } = renderWithHeader();
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    rerender(
      <nav aria-label="Navegación principal">
        <Link href={QUEUE}>Cola</Link>
      </nav>,
    );
    await userEvent.click(headerLink());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([QUEUE]);
  });
});

/** FIX-01 (B): the app shell's «Cerrar sesión» (a server-action form) asks too. */
describe("FIX-01: signing out from the app shell", () => {
  const renderWithLogout = (logout: () => void) =>
    render(
      <>
        <form action={logout}>
          <button type="submit">Cerrar sesión</button>
        </form>
        <NewConsultationForm patientId={PATIENT} />
      </>,
    );
  const logoutButton = () => screen.getByRole("button", { name: "Cerrar sesión" });

  it("clean form: signs out without asking", async () => {
    const logout = vi.fn();
    const confirm = vi.spyOn(window, "confirm");
    renderWithLogout(logout);
    await userEvent.click(logoutButton());
    expect(confirm).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("unsaved changes, cancelled: keeps the session and the values; the form's own save still doesn't ask", async () => {
    const logout = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithLogout(logout);
    await userEvent.type(textbox("Motivo de consulta"), "Vómito");
    await userEvent.click(logoutButton());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    expect(textbox("Motivo de consulta")).toHaveValue("Vómito");

    await userEvent.click(saveButton());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(action.create).toHaveBeenCalledTimes(1);
  });
});

describe("closing in one step («Cerrar consulta»)", () => {
  const closeButton = () => screen.getByRole("button", { name: /Cerrar consulta|Cerrando…|Consulta cerrada/ });

  it("is offered from the first save, next to «Guardar borrador»", () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    expect(saveButton()).toBeEnabled();
    expect(closeButton()).toBeEnabled();
  });

  it("with required fields missing, the dialog lists them and nothing is written", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vacuna");
    await userEvent.click(closeButton());
    const dialog = screen.getByRole("dialog", { name: "¿Cerrar la consulta?" });
    expect(within(dialog).queryByRole("button", { name: "Sí, cerrar consulta" })).toBeNull();
    expect(within(dialog).getByText(/Escribe el diagnóstico/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Volver al formulario" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(closeButton()).toHaveFocus();
    expect(action.createClosed).not.toHaveBeenCalled();
    expect(action.create).not.toHaveBeenCalled();
  });

  it("confirmed: creates it closed in one call (no draft first) and opens the detail", async () => {
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vacuna");
    await userEvent.type(textbox("A — Diagnóstico"), "Sano");
    await userEvent.type(textbox("P — Plan"), "Refuerzo en un año");
    await userEvent.click(closeButton());
    await userEvent.click(screen.getByRole("button", { name: "Sí, cerrar consulta" }));
    expect(action.create).not.toHaveBeenCalled();
    expect(action.createClosed).toHaveBeenCalledTimes(1);
    expect(action.createClosed).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: PATIENT, chiefComplaint: "Vacuna", diagnosis: "Sano", plan: "Refuerzo en un año" }),
    );
    expect(router.push).toHaveBeenCalledWith(`/consultas/${CREATED}`);
    expect(closeButton()).toHaveTextContent("Consulta cerrada");
    expect(saveButton()).toBeDisabled();
  });

  it("an uncertain close is never retried and blocks both buttons", async () => {
    action.createClosed.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<NewConsultationForm patientId={PATIENT} />);
    await userEvent.type(textbox("Motivo de consulta"), "Vacuna");
    await userEvent.type(textbox("A — Diagnóstico"), "Sano");
    await userEvent.type(textbox("P — Plan"), "Refuerzo");
    await userEvent.click(closeButton());
    await userEvent.click(screen.getByRole("button", { name: "Sí, cerrar consulta" }));
    expect(screen.getByText("No se pudo confirmar el resultado")).toBeInTheDocument();
    expect(closeButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(action.createClosed).toHaveBeenCalledTimes(1);
  });
});
