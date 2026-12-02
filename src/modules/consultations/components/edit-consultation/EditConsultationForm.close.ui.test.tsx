/**
 * Closing a consultation from the edit screen: the real form, hook, payload
 * model and the schema's closing rule; server actions, router and next/link
 * are mocked. Synthetic data only.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
// Every render gets a fresh QueryClient: the forms and record actions write through useMutation.
import { renderWithQueryClient as render } from "@/test/query-client";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsultationActionResult, ConsultationReadResult, ConsultationWriteReceipt } from "../../actions/action-result";
import type { ConsultationDetail } from "../../types";
import { consultationDetail, FIXTURE_CONSULTATION, FIXTURE_PATIENT } from "../../ui/test-fixtures";

const actions = vi.hoisted(() => ({ update: vi.fn(), read: vi.fn(), close: vi.fn() }));
vi.mock("../../actions/consultation.actions", () => ({
  updateConsultationDraftAction: actions.update,
  getConsultationForEditAction: actions.read,
  closeConsultationAction: actions.close,
}));

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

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

const { EditConsultationForm, EDIT_LEAVE_PROMPTS } = await import("./EditConsultationForm");
/** The same mocked next/link, used to render the app shell's header next to the form. */
const { default: Link } = await import("next/link");

type Result = ConsultationActionResult<ConsultationWriteReceipt>;
const DETAIL_HREF = `/consultas/${FIXTURE_CONSULTATION}`;

/** A draft missing diagnosis and plan (the fixture's defaults). */
const incomplete = consultationDetail({ version: 3, chiefComplaint: "Cojera", diagnosis: null, plan: null });
/** A draft ready to close as stored. */
const complete = consultationDetail({ version: 3, chiefComplaint: "Cojera", diagnosis: "Esguince (provisional)", plan: "Reposo" });

function closed(viewRefreshed = true): Result {
  return { ok: true, viewRefreshed, data: { id: FIXTURE_CONSULTATION, patientId: FIXTURE_PATIENT, status: "CLOSED", version: 4, savedAt: "2026-11-15T16:42:00.000Z" } };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const textbox = (name: string) => screen.getByRole("textbox", { name });
const closeButton = () => screen.getByRole("button", { name: /Cerrar consulta|Cerrando…/ });
const saveButton = () => screen.getByRole("button", { name: /Guardar cambios|Guardando…/ });
const dialog = () => screen.getByRole("dialog", { name: "¿Cerrar la consulta?" });
function unloadIsBlocked(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const renderForm = (detail: ConsultationDetail = complete) => render(<EditConsultationForm detail={detail} />);

/** Opens the dialog and confirms. */
async function closeAndConfirm() {
  await userEvent.click(closeButton());
  await userEvent.click(within(dialog()).getByRole("button", { name: "Sí, cerrar consulta" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  navigation.visited = [];
  actions.close.mockResolvedValue(closed());
});

describe("availability", () => {
  it("offers «Cerrar consulta» for a DRAFT", () => {
    renderForm();
    expect(closeButton()).toBeEnabled();
  });

  it("offers no close action on a CLOSED consultation (read-only)", () => {
    renderForm(consultationDetail({ ...complete, status: "CLOSED", closedAt: new Date() }));
    expect(screen.queryByRole("button", { name: "Cerrar consulta" })).not.toBeInTheDocument();
    expect(textbox("P — Plan")).toBeDisabled();
  });
});

describe("explicit confirmation", () => {
  it("opens a dialog that states the close is irreversible, with focus on Cancelar; nothing is sent yet", async () => {
    renderForm();
    await userEvent.click(closeButton());
    expect(dialog()).toHaveTextContent("Cerrar es irreversible.");
    expect(dialog()).toHaveTextContent("no se podrá editar, reabrir ni volver a borrador");
    expect(within(dialog()).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(actions.close).not.toHaveBeenCalled();
  });

  it("Enter on the initial focus cancels instead of closing (no accidental close)", async () => {
    renderForm();
    await userEvent.click(closeButton());
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.close).not.toHaveBeenCalled();
  });

  it("Cancelar and Escape close the dialog without sending, keeping local values", async () => {
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    await userEvent.click(closeButton());
    await userEvent.click(within(dialog()).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(closeButton());
    fireEvent(dialog(), new Event("cancel", { cancelable: true })); // Escape
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.close).not.toHaveBeenCalled();
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
  });

  it.each([
    ["Cancelar", async () => userEvent.click(within(dialog()).getByRole("button", { name: "Cancelar" }))],
    ["Escape", async () => fireEvent(dialog(), new Event("cancel", { cancelable: true }))],
  ])("%s returns focus to «Cerrar consulta»", async (_label, cancel) => {
    renderForm();
    await userEvent.click(closeButton());
    expect(within(dialog()).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    await act(async () => {
      await cancel();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(closeButton()).toHaveFocus();
    expect(actions.close).not.toHaveBeenCalled();
  });

  it("«Volver al formulario» (missing fields) also returns focus to «Cerrar consulta»", async () => {
    renderForm(incomplete);
    await userEvent.click(closeButton());
    await userEvent.click(within(dialog()).getByRole("button", { name: "Volver al formulario" }));
    expect(closeButton()).toHaveFocus();
  });

  it("confirming doesn't pull focus to the (now disabled) close button", async () => {
    const pending = deferred<Result>();
    actions.close.mockReturnValue(pending.promise);
    renderForm();
    await closeAndConfirm();
    expect(closeButton()).toBeDisabled();
    expect(closeButton()).not.toHaveFocus();
    await act(async () => pending.resolve(closed()));
  });

  it("lists the missing required fields (schema rule) and offers no confirmation", async () => {
    renderForm(incomplete);
    await userEvent.click(closeButton());
    const missing = within(dialog()).getByRole("alert");
    expect(missing).toHaveTextContent("Para cerrar, completa:");
    expect(missing).toHaveTextContent("A — Diagnóstico: Escribe el diagnóstico para cerrar la consulta (puede ser provisional).");
    expect(missing).toHaveTextContent("P — Plan: Escribe el plan para cerrar la consulta (puede ser provisional).");
    expect(missing).not.toHaveTextContent("Motivo de consulta");
    expect(within(dialog()).queryByRole("button", { name: "Sí, cerrar consulta" })).not.toBeInTheDocument();
    expect(actions.close).not.toHaveBeenCalled();
  });

  it("doesn't require vital signs", async () => {
    renderForm(consultationDetail({ ...complete, weightKg: null, temperatureC: null, heartRateBpm: null }));
    await userEvent.click(closeButton());
    expect(within(dialog()).getByRole("button", { name: "Sí, cerrar consulta" })).toBeInTheDocument();
  });
});

describe("closing", () => {
  it("closes as stored: id and expectedVersion only", async () => {
    renderForm();
    await closeAndConfirm();
    expect(actions.close).toHaveBeenCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3 });
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("pending changes travel in the same close (existing atomic contract), announced in the dialog", async () => {
    renderForm(incomplete);
    await userEvent.type(textbox("A — Diagnóstico"), "Esguince (provisional)");
    await userEvent.type(textbox("P — Plan"), "Reposo");
    await userEvent.click(closeButton());
    expect(dialog()).toHaveTextContent("Los cambios sin guardar del formulario se guardarán en el mismo cierre.");
    await userEvent.click(within(dialog()).getByRole("button", { name: "Sí, cerrar consulta" }));

    expect(actions.close).toHaveBeenCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, diagnosis: "Esguince (provisional)", plan: "Reposo" });
    expect(actions.update).not.toHaveBeenCalled(); // no separate save
    const [input] = actions.close.mock.calls[0];
    for (const key of ["status", "closedAt", "veterinarianId", "patientId", "createdById", "updatedById"]) expect(input).not.toHaveProperty(key);
  });

  it("confirmed: success message, read-only form, no more actions, navigates to the detail", async () => {
    renderForm();
    await userEvent.type(textbox("O — Hallazgos objetivos"), "Claudicación");
    await closeAndConfirm();

    expect(screen.getByRole("status")).toHaveTextContent("Consulta cerrada a las");
    expect(router.push).toHaveBeenCalledWith(DETAIL_HREF);
    expect(textbox("P — Plan")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Cerrar consulta" })).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(unloadIsBlocked()).toBe(false);
  });

  it("viewRefreshed: false is a confirmed close", async () => {
    actions.close.mockResolvedValueOnce(closed(false));
    renderForm();
    await closeAndConfirm();
    expect(router.push).toHaveBeenCalledWith(DETAIL_HREF);
    expect(screen.getByRole("status")).toHaveTextContent("Los cambios están guardados");
    expect(textbox("P — Plan")).toBeDisabled();
  });

  it("navigation failure: no second write; the status links to the detail", async () => {
    router.push.mockImplementationOnce(() => {
      throw new Error("navigation failed");
    });
    renderForm();
    await closeAndConfirm();
    expect(screen.getByRole("link", { name: "Ver la consulta" })).toHaveAttribute("href", DETAIL_HREF);
    act(() => saveButton().closest("form")!.requestSubmit());
    expect(actions.close).toHaveBeenCalledTimes(1);
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("while closing: one request, everything disabled, the state is announced", async () => {
    const pending = deferred<Result>();
    actions.close.mockReturnValue(pending.promise);
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();

    expect(closeButton()).toHaveTextContent("Cerrando…");
    expect(closeButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(textbox("P — Plan")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Cerrando la consulta…");
    await userEvent.click(closeButton());
    act(() => saveButton().closest("form")!.requestSubmit());
    expect(actions.close).toHaveBeenCalledTimes(1);
    expect(actions.update).not.toHaveBeenCalled();
    await act(async () => pending.resolve(closed()));
  });
});

describe("failures keep the data", () => {
  it("server validation (e.g. blank after trimming): field errors, values kept, closing again allowed", async () => {
    actions.close.mockResolvedValueOnce({
      ok: false,
      code: "INVALID_INPUT",
      message: "Revisa los campos marcados.",
      fieldErrors: { plan: ["Escribe el plan para cerrar la consulta (puede ser provisional)."] },
      formErrors: [],
    });
    renderForm();
    await userEvent.type(textbox("S — Anamnesis"), " más");
    await closeAndConfirm();
    expect(textbox("P — Plan")).toHaveAccessibleDescription(/Escribe el plan para cerrar la consulta/);
    expect(textbox("S — Anamnesis")).toHaveValue("Desde ayer más");
    expect(closeButton()).toBeEnabled();
  });

  it("STALE_VERSION: values kept, closing and saving blocked, explicit reload offered", async () => {
    actions.close.mockResolvedValueOnce({
      ok: false,
      code: "STALE_VERSION",
      message: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
      expectedVersion: 3,
      currentVersion: 4,
    });
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();

    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(screen.getByRole("status")).toHaveTextContent("Hay cambios más recientes");
    expect(closeButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
    await userEvent.click(closeButton());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closed concurrently by someone else (CLOSED): message, fields locked with local values, no more writes", async () => {
    actions.close.mockResolvedValueOnce({ ok: false, code: "CLOSED", message: "La consulta está cerrada y es de solo lectura." });
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();

    expect(screen.getByRole("alert")).toHaveTextContent("La consulta está cerrada y es de solo lectura.");
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(textbox("P — Plan")).toBeDisabled();
    expect(closeButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ver la consulta" })).toHaveAttribute("href", DETAIL_HREF);
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("uncertain close", () => {
  async function uncertain(kind: "no-response" | "unexpected" = "no-response") {
    if (kind === "no-response") actions.close.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    else actions.close.mockResolvedValueOnce({ ok: false, code: "UNEXPECTED", message: "No se pudo completar la operación." });
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();
  }

  it.each(["no-response", "unexpected"] as const)(
    "%s: not presented as closed, values kept, every write blocked, nothing automatic",
    async (kind) => {
      await uncertain(kind);
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("No se pudo confirmar el cierre");
      expect(status).not.toHaveTextContent("Consulta cerrada");
      expect(router.push).not.toHaveBeenCalled();
      expect(textbox("P — Plan")).toHaveValue("Reposo y control");
      expect(textbox("P — Plan")).toBeDisabled();
      expect(closeButton()).toBeDisabled();
      expect(saveButton()).toBeDisabled();
      expect(screen.getByRole("button", { name: "Comprobar estado actual" })).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(actions.close).toHaveBeenCalledTimes(1);
      expect(actions.read).not.toHaveBeenCalled(); // checking is explicit
    },
  );

  it("check finds it CLOSED by someone else: local values stay visible (not replaced), everything locked", async () => {
    await uncertain();
    actions.read.mockResolvedValueOnce({
      ok: true,
      data: consultationDetail({ ...complete, version: 4, status: "CLOSED", closedAt: new Date(), plan: "Plan de otra persona" }),
    });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));

    expect(actions.read).toHaveBeenCalledWith(FIXTURE_CONSULTATION);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("La consulta aparece cerrada");
    expect(status).toHaveTextContent("pueden diferir de los guardados");
    // Not replaced by the stored version.
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(screen.queryByDisplayValue("Plan de otra persona")).not.toBeInTheDocument();
    // Locked: no field, save or close.
    expect(textbox("P — Plan")).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(closeButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ver la consulta" })).toHaveAttribute("href", DETAIL_HREF);
    act(() => saveButton().closest("form")!.requestSubmit());
    expect(actions.close).toHaveBeenCalledTimes(1);
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("check finds it DRAFT at the same version: a cautious message, no conclusion, no automatic close", async () => {
    await uncertain();
    actions.read.mockResolvedValueOnce({ ok: true, data: complete });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("La consulta todavía aparece en borrador");
    expect(status).toHaveTextContent("Es posible que el cierre anterior siga procesándose");
    expect(status).not.toHaveTextContent(/no se aplicó/);
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(actions.close).toHaveBeenCalledTimes(1); // nothing automatic
  });

  it("offers a new explicit check, which can then find it CLOSED (the earlier close was still processing)", async () => {
    await uncertain();
    actions.read.mockResolvedValueOnce({ ok: true, data: complete });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));

    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 4, status: "CLOSED", closedAt: new Date() }) });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar de nuevo" }));
    expect(actions.read).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("La consulta aparece cerrada");
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(closeButton()).toBeDisabled();
  });

  it("a manual retry from there still carries the same expectedVersion (a late first close makes it fail safely)", async () => {
    await uncertain();
    actions.read.mockResolvedValueOnce({ ok: true, data: complete });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));
    expect(closeButton()).toBeEnabled();

    actions.close.mockResolvedValueOnce({ ok: false, code: "CLOSED", message: "La consulta está cerrada y es de solo lectura." });
    await closeAndConfirm();
    expect(actions.close).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Reposo y control" });
    expect(screen.getByRole("alert")).toHaveTextContent("La consulta está cerrada y es de solo lectura.");
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(closeButton()).toBeDisabled();
  });

  it("check finds it DRAFT at another version: a conflict (values kept, writing blocked, explicit reload)", async () => {
    await uncertain();
    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 5 }) });
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));
    expect(screen.getByRole("status")).toHaveTextContent("Hay cambios más recientes");
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(closeButton()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
  });

  it("a failed check stays uncertain and keeps the data", async () => {
    await uncertain();
    actions.read.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await userEvent.click(screen.getByRole("button", { name: "Comprobar estado actual" }));
    expect(screen.getByRole("status")).toHaveTextContent("Tampoco se pudo comprobar el estado actual.");
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(closeButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Comprobar estado actual" })).toBeInTheDocument();
  });
});

describe("AUD-02: closing with an observation retained only locally", () => {
  it("T7: the close payload excludes it and the closed form doesn't present it as saved", async () => {
    renderForm(); // complete draft, no physical exam stored
    const ears = () => screen.getByRole("group", { name: "Oídos" });
    await userEvent.click(within(ears()).getByRole("radio", { name: "Anormal" }));
    await userEvent.type(textbox("Hallazgos — Oídos"), "Otitis externa");
    await userEvent.click(within(ears()).getByRole("radio", { name: "Normal" }));
    await closeAndConfirm();

    expect(actions.close).toHaveBeenCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, physicalExam: { oidos: { status: "normal" } } });
    expect(textbox("P — Plan")).toBeDisabled(); // closed: read-only
    expect(within(ears()).queryByText("Observación guardada:")).not.toBeInTheDocument();
  });
});

describe("double confirmation", () => {
  it("two clicks on «Sí, cerrar consulta» in the same tick send one close (synchronous guard)", async () => {
    const pending = deferred<Result>();
    actions.close.mockReturnValueOnce(pending.promise);
    renderForm();
    await userEvent.click(closeButton());
    const confirmButton = within(dialog()).getByRole("button", { name: "Sí, cerrar consulta" });
    act(() => {
      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);
    });
    // The guard is synchronous; the request starts a microtask later (useMutation). One request, still.
    await vi.waitFor(() => expect(actions.close).toHaveBeenCalledTimes(1));
    await act(async () => pending.resolve(closed()));
    expect(actions.close).toHaveBeenCalledTimes(1);
  });
});

describe("F-1: unload warning during a close, even with a clean form", () => {
  const noResponse = () => actions.close.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const checkButton = () => screen.getByRole("button", { name: /Comprobar estado actual|Comprobar de nuevo|Comprobando…/ });

  it("closing as stored: warns while pending, not after the close is confirmed", async () => {
    const pending = deferred<Result>();
    actions.close.mockReturnValueOnce(pending.promise);
    renderForm();
    expect(unloadIsBlocked()).toBe(false);
    await closeAndConfirm();
    expect(screen.getByRole("status")).toHaveTextContent("Cerrando la consulta…");
    expect(unloadIsBlocked()).toBe(true);
    await act(async () => pending.resolve(closed()));
    expect(screen.getByRole("status")).toHaveTextContent("Consulta cerrada");
    expect(unloadIsBlocked()).toBe(false);
  });

  it("keeps warning while the close is unconfirmed (uncertain, checking, still a DRAFT), not once it's found CLOSED", async () => {
    noResponse();
    renderForm();
    await closeAndConfirm();
    expect(screen.getByRole("status")).toHaveTextContent("No se pudo confirmar el cierre");
    expect(unloadIsBlocked()).toBe(true); // close-uncertain

    const firstCheck = deferred<ConsultationReadResult<ConsultationDetail>>();
    actions.read.mockReturnValueOnce(firstCheck.promise);
    await userEvent.click(checkButton());
    expect(checkButton()).toHaveTextContent("Comprobando…");
    expect(unloadIsBlocked()).toBe(true); // checking
    await act(async () => firstCheck.resolve({ ok: true, data: complete }));
    expect(screen.getByRole("status")).toHaveTextContent("La consulta todavía aparece en borrador");
    expect(unloadIsBlocked()).toBe(true); // draft-unconfirmed: the close may still be processing

    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 4, status: "CLOSED", closedAt: new Date() }) });
    await userEvent.click(checkButton());
    expect(screen.getByRole("status")).toHaveTextContent("La consulta aparece cerrada");
    expect(unloadIsBlocked()).toBe(false); // settled, nothing local to lose
  });

  it("a check that finds another version is a neutral conflict; a clean reload warns while pending and stops after", async () => {
    noResponse();
    renderForm();
    await closeAndConfirm();
    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 5 }) });
    await userEvent.click(checkButton());

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Hay cambios más recientes");
    expect(status).toHaveTextContent("el cierre no se aplicó sobre tu versión");
    expect(screen.queryByText(/Otra persona/)).not.toBeInTheDocument();
    expect(unloadIsBlocked()).toBe(false); // clean form, nothing pending

    const confirm = vi.spyOn(window, "confirm");
    const reload = deferred<ConsultationReadResult<ConsultationDetail>>();
    actions.read.mockReturnValueOnce(reload.promise);
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(confirm).not.toHaveBeenCalled(); // nothing local to discard
    expect(unloadIsBlocked()).toBe(true); // reloading
    await act(async () => reload.resolve({ ok: true, data: consultationDetail({ ...complete, version: 5 }) }));
    expect(unloadIsBlocked()).toBe(false);
    expect(closeButton()).toBeEnabled();
  });

  it("removes the listener when the form unmounts while closing", async () => {
    const pending = deferred<Result>();
    actions.close.mockReturnValueOnce(pending.promise);
    const { unmount } = renderForm();
    await closeAndConfirm();
    expect(unloadIsBlocked()).toBe(true);
    unmount();
    expect(unloadIsBlocked()).toBe(false);
    await act(async () => pending.resolve(closed()));
  });

  it("removes the listener when the form unmounts while the close is uncertain", async () => {
    noResponse();
    const { unmount } = renderForm();
    await closeAndConfirm();
    expect(unloadIsBlocked()).toBe(true);
    unmount();
    expect(unloadIsBlocked()).toBe(false);
  });
});

describe("F-2: a close conflict after an uncertain save stays neutral", () => {
  it("UNEXPECTED save, then a rejected retry, then a close answered STALE_VERSION: no attribution, values kept", async () => {
    renderForm();
    await userEvent.type(textbox("P — Plan"), " y control");
    actions.update.mockResolvedValueOnce({ ok: false, code: "UNEXPECTED", message: "No se pudo completar la operación." });
    await userEvent.click(saveButton());
    expect(screen.getByRole("status")).toHaveTextContent("No se pudo confirmar el guardado");

    // A confirmed rejection before any write: back to idle, but the earlier save is still unsettled.
    actions.update.mockResolvedValueOnce({ ok: false, code: "INVALID_INPUT", message: "Revisa los campos marcados.", fieldErrors: {}, formErrors: [] });
    await userEvent.click(saveButton());

    actions.close.mockResolvedValueOnce({
      ok: false,
      code: "STALE_VERSION",
      message: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
      expectedVersion: 3,
      currentVersion: 4,
    });
    await closeAndConfirm();
    expect(actions.close).toHaveBeenCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Reposo y control" });
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Puede que tu guardado anterior sí se haya aplicado");
    expect(screen.queryByText(/Otra persona/)).not.toBeInTheDocument();
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
    expect(closeButton()).toBeDisabled();
  });
});

/**
 * FIX-01 (C): while the outcome of an irreversible close is unknown, in-app
 * navigation asks with its own question, even with a clean form, like the
 * beforeunload warning does; once the state is settled it stops asking.
 */
describe("FIX-01: leaving while a close is unconfirmed", () => {
  const QUEUE = "/cola";
  const noResponse = () => actions.close.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const checkButton = () => screen.getByRole("button", { name: /Comprobar estado actual|Comprobar de nuevo|Comprobando…/ });
  const headerLink = () => screen.getByRole("link", { name: "Cola" });
  const renderWithHeader = (detail: ConsultationDetail = complete) =>
    render(
      <>
        <nav aria-label="Navegación principal">
          <Link href={QUEUE}>Cola</Link>
        </nav>
        <EditConsultationForm detail={detail} />
      </>,
    );

  it("close-uncertain with a clean form: the header asks (uncertain-close question); cancelling stays", async () => {
    noResponse();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await closeAndConfirm();
    expect(screen.getByRole("status")).toHaveTextContent("No se pudo confirmar el cierre");
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.uncertainClose);
    expect(confirm).not.toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.unsaved);
    expect(navigation.visited).toEqual([]);
    expect(screen.getByRole("button", { name: "Comprobar estado actual" })).toBeInTheDocument();
    expect(unloadIsBlocked()).toBe(true);
  });

  it("found CLOSED with local edits: leaving asks the blocked question, not «unsaved changes»", async () => {
    noResponse();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();
    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 4, status: "CLOSED", closedAt: new Date() }) });
    await userEvent.click(checkButton());
    expect(screen.getByRole("status")).toHaveTextContent("La consulta aparece cerrada");

    expect(screen.queryByRole("link", { name: "Cancelar" })).not.toBeInTheDocument();
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.blocked);
    expect(confirm).not.toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.unsaved);
    expect(navigation.visited).toEqual([]);
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
  });

  it("close-uncertain: this screen's own link asks too, and confirming leaves", async () => {
    noResponse();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithHeader();
    await closeAndConfirm();
    await userEvent.click(screen.getByRole("link", { name: "Ver consulta" }));
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.uncertainClose);
    expect(navigation.visited).toEqual([DETAIL_HREF]);
  });

  it("close-uncertain with local changes: one question, the uncertain-close one (it also mentions unsaved data)", async () => {
    noResponse();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await userEvent.type(textbox("P — Plan"), " y control");
    await closeAndConfirm();
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.uncertainClose);
    expect(textbox("P — Plan")).toHaveValue("Reposo y control");
  });

  it("draft-unconfirmed: still asks; once a check finds it CLOSED, leaves without asking", async () => {
    noResponse();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderWithHeader();
    await closeAndConfirm();
    actions.read.mockResolvedValueOnce({ ok: true, data: complete });
    await userEvent.click(checkButton());
    expect(screen.getByRole("status")).toHaveTextContent("La consulta todavía aparece en borrador");
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenLastCalledWith(EDIT_LEAVE_PROMPTS.uncertainClose);
    expect(navigation.visited).toEqual([]);

    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...complete, version: 4, status: "CLOSED", closedAt: new Date() }) });
    await userEvent.click(checkButton());
    expect(screen.getByRole("status")).toHaveTextContent("La consulta aparece cerrada");
    await userEvent.click(headerLink());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(navigation.visited).toEqual([QUEUE]);
  });

  it("a confirmed close leaves without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await closeAndConfirm();
    expect(screen.getByRole("status")).toHaveTextContent("Consulta cerrada");
    await userEvent.click(headerLink());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([QUEUE]);
  });
});
