/**
 * The edit flow: the real form, hook and payload model; the server actions
 * and next/link are mocked. Synthetic data only.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (href: string) => navigation.visited.push(href) }) }));
const queueApi = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/http/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/api-client")>()),
  api: { post: queueApi.post },
}));

/** next/link as an anchor that, like the real one, navigates only when onClick didn't cancel. */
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

const { EditConsultationForm, EDIT_LEAVE_PROMPTS, RELOAD_PROMPT } = await import("./EditConsultationForm");
/** The same mocked next/link, used to render the app shell's header next to the form. */
const { default: Link } = await import("next/link");

type Result = ConsultationActionResult<ConsultationWriteReceipt>;
const DETAIL_HREF = `/consultas/${FIXTURE_CONSULTATION}`;

const draft = consultationDetail({
  version: 3,
  chiefComplaint: "Cojera",
  subjective: "Desde ayer",
  diagnosis: null,
  weightKg: 4.2,
  temperatureC: 38.5,
  physicalExam: { ojos: { status: "abnormal", notes: "Secreción" }, sistema_antiguo: { status: "normal" } },
});

function saved(version: number, viewRefreshed = true): Result {
  return { ok: true, viewRefreshed, data: { id: FIXTURE_CONSULTATION, patientId: FIXTURE_PATIENT, status: "DRAFT", version, savedAt: "2026-11-15T16:42:00.000Z" } };
}
const stale = (currentVersion: number): Result => ({
  ok: false,
  code: "STALE_VERSION",
  message: "Otra persona guardó cambios en esta consulta. Recarga para ver la versión actual antes de continuar.",
  expectedVersion: 3,
  currentVersion,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const textbox = (name: string) => screen.getByRole("textbox", { name });
const saveButton = () => screen.getByRole("button", { name: /Guardar cambios|Guardando…/ });
const submitForm = () => act(() => saveButton().closest("form")!.requestSubmit());
function unloadIsBlocked(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const renderForm = (detail: ConsultationDetail = draft) => render(<EditConsultationForm detail={detail} />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  navigation.visited = [];
  actions.update.mockResolvedValue(saved(4));
});

describe("loading an existing draft", () => {
  it("preloads SOAP, vital signs and the physical exam", () => {
    renderForm();
    expect(textbox("Motivo de consulta")).toHaveValue("Cojera");
    expect(textbox("S — Anamnesis")).toHaveValue("Desde ayer");
    expect(textbox("A — Diagnóstico")).toHaveValue("");
    expect(textbox("Peso")).toHaveValue("4.2");
    expect(textbox("Temperatura")).toHaveValue("38.5");
    expect(within(screen.getByRole("group", { name: "Ojos" })).getByRole("radio", { name: "Anormal" })).toBeChecked();
    expect(textbox("Hallazgos — Ojos")).toHaveValue("Secreción");
  });

  it("has nothing to save until something changes; moving between its fields doesn't save", async () => {
    renderForm();
    expect(saveButton()).toBeDisabled();
    await userEvent.type(textbox("P — Plan"), "Control");
    await userEvent.tab();
    expect(saveButton()).toBeEnabled();
    expect(actions.update).not.toHaveBeenCalled();
  });
});

describe("saving", () => {
  it("sends only the changed fields, cleared ones as null, with expectedVersion and no identity", async () => {
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Control en 7 días");
    await userEvent.clear(textbox("S — Anamnesis"));
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Control en 7 días", subjective: null });
    const [input] = actions.update.mock.calls[0];
    for (const key of ["veterinarianId", "patientId", "createdById", "updatedById", "createdAt", "status", "closedAt", "attendedAt"]) {
      expect(input).not.toHaveProperty(key);
    }
  });

  it("keeps stored exam entries and systems outside the catalog when changing another system", async () => {
    renderForm();
    await userEvent.click(within(screen.getByRole("group", { name: "Oídos" })).getByRole("radio", { name: "Normal" }));
    await userEvent.click(saveButton());
    expect(actions.update.mock.calls[0][0].physicalExam).toEqual({
      ojos: { status: "abnormal", notes: "Secreción" },
      sistema_antiguo: { status: "normal" },
      oidos: { status: "normal" },
    });
  });

  it("after a confirmed save, uses the new version and only sends later changes", async () => {
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan A");
    await userEvent.click(saveButton());
    expect(screen.getByRole("status")).toHaveTextContent("Borrador guardado a las");
    expect(saveButton()).toBeDisabled(); // nothing pending

    actions.update.mockResolvedValueOnce(saved(5));
    await userEvent.type(textbox("A — Diagnóstico"), "Gastritis");
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 4, diagnosis: "Gastritis" });
  });

  it("treats viewRefreshed: false as a confirmed save (no retry)", async () => {
    actions.update.mockResolvedValueOnce(saved(4, false));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan A");
    await userEvent.click(saveButton());
    expect(screen.getByRole("status")).toHaveTextContent("Los cambios están guardados");
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(saveButton()).toBeDisabled();
  });

  it("validation errors keep the values and allow saving again", async () => {
    actions.update.mockResolvedValueOnce({
      ok: false,
      code: "INVALID_INPUT",
      message: "Revisa los campos marcados.",
      fieldErrors: { weightKg: ["El peso debe ser un número."] },
      formErrors: [],
    });
    renderForm();
    await userEvent.clear(textbox("Peso"));
    await userEvent.type(textbox("Peso"), ",");
    await userEvent.click(saveButton());
    expect(textbox("Peso")).toHaveValue(",");
    expect(textbox("Peso")).toHaveAccessibleDescription(/El peso debe ser un número\./);
    expect(saveButton()).toBeEnabled();
  });
});

describe("double submission", () => {
  it("a double click or a second submit in flight sends one request; saving is shown", async () => {
    const pending = deferred<Result>();
    actions.update.mockReturnValue(pending.promise);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.dblClick(saveButton());
    submitForm();
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(saveButton()).toHaveTextContent("Guardando…");
    expect(saveButton()).toBeDisabled();
    // A save never locks the fields: typing continues while it is in flight (autosave).
    expect(textbox("P — Plan")).toBeEnabled();
    await act(async () => pending.resolve(saved(4)));
  });

  it("two submissions in the same tick send one request", async () => {
    const pending = deferred<Result>();
    actions.update.mockReturnValue(pending.promise);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    act(() => {
      const form = saveButton().closest("form")!;
      form.requestSubmit();
      form.requestSubmit();
    });
    // The guard is synchronous; the request starts a microtask later (useMutation). One request, still.
    await vi.waitFor(() => expect(actions.update).toHaveBeenCalledTimes(1));
    await act(async () => pending.resolve(saved(4)));
    expect(actions.update).toHaveBeenCalledTimes(1);
  });
});

describe("version conflict (STALE_VERSION)", () => {
  async function conflict() {
    actions.update.mockResolvedValueOnce(stale(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Mi plan local");
    await userEvent.click(saveButton());
  }

  it("keeps every local value, blocks saving and explains the conflict and the reload", async () => {
    await conflict();
    expect(textbox("P — Plan")).toHaveValue("Mi plan local");
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Hay cambios más recientes");
    expect(status).toHaveTextContent("Cargar la versión actual descartará los cambios de este formulario.");
    expect(saveButton()).toBeDisabled();
    submitForm();
    expect(actions.update).toHaveBeenCalledTimes(1);
  });

  it("reload rejected: nothing is fetched or discarded", async () => {
    await conflict();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(confirm).toHaveBeenCalledWith(RELOAD_PROMPT);
    expect(actions.read).not.toHaveBeenCalled();
    expect(textbox("P — Plan")).toHaveValue("Mi plan local");
  });

  it("reload accepted: loads the stored version, discards local changes and allows editing at the new version", async () => {
    await conflict();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const current = consultationDetail({ ...draft, version: 4, plan: "Plan de otra persona" });
    actions.read.mockResolvedValueOnce({ ok: true, data: current } satisfies ConsultationReadResult<ConsultationDetail>);
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));

    expect(actions.read).toHaveBeenCalledWith(FIXTURE_CONSULTATION);
    expect(textbox("P — Plan")).toHaveValue("Plan de otra persona");
    expect(screen.getByRole("status")).toHaveTextContent("Se cargó la versión actual de la consulta.");
    expect(screen.queryByRole("button", { name: "Cargar versión actual" })).not.toBeInTheDocument();

    await userEvent.type(textbox("A — Diagnóstico"), "Gastritis");
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 4, diagnosis: "Gastritis" });
  });

  it("a failed reload keeps the local values and the conflict", async () => {
    await conflict();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    actions.read.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar la versión actual. Tus cambios siguen en el formulario");
    expect(textbox("P — Plan")).toHaveValue("Mi plan local");
    expect(saveButton()).toBeDisabled();
  });

  it("if someone closed it meanwhile, the reloaded form is read-only", async () => {
    await conflict();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...draft, version: 5, status: "CLOSED", closedAt: new Date(), diagnosis: "D", plan: "P" }) });
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(screen.getByRole("status")).toHaveTextContent("La consulta fue cerrada por otra persona");
    expect(textbox("P — Plan")).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Ver la consulta" })).toHaveAttribute("href", DETAIL_HREF);
  });
});

describe("uncertain and blocking results", () => {
  it("no response: says it can't confirm, keeps the data, never retries automatically, allows a safe manual retry", async () => {
    actions.update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());

    expect(screen.getByRole("status")).toHaveTextContent("No se pudo confirmar el guardado");
    expect(textbox("P — Plan")).toHaveValue("Plan local");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(actions.update).toHaveBeenCalledTimes(1); // nothing automatic

    // Manual retry carries the same expectedVersion: if the first save landed, the server answers STALE_VERSION.
    actions.update.mockResolvedValueOnce(stale(4));
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Plan local" });
    expect(screen.getByRole("status")).toHaveTextContent("Hay cambios más recientes");
    // The newer version may be this user's own earlier save: never attributed to someone else.
    expect(screen.getByRole("status")).toHaveTextContent("Puede que tu guardado anterior sí se haya aplicado");
    expect(screen.queryByText(/Otra persona/)).not.toBeInTheDocument();
  });

  it.each([
    // Closed elsewhere: says so, and that the typing after the last save isn't in the record.
    ["CLOSED", "La consulta se cerró desde otra pantalla"],
    ["DEACTIVATED", "La consulta está desactivada y no se puede modificar."],
    ["NOT_FOUND", "La consulta no existe."],
    ["FORBIDDEN", "No tienes permiso para realizar esta acción con consultas."],
  ] as const)("%s: shows the message, locks the fields keeping the local values, and blocks saving", async (code, message) => {
    actions.update.mockResolvedValueOnce({ ok: false, code, message });
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    // Locked, not cleared or replaced.
    expect(textbox("P — Plan")).toHaveValue("Plan local");
    expect(textbox("Motivo de consulta")).toHaveValue("Cojera");
    for (const control of [...screen.getAllByRole("textbox"), ...screen.getAllByRole("radio")]) expect(control).toBeDisabled();
    expect(screen.getByRole("button", { name: "Quitar selección" })).toBeDisabled(); // native <fieldset disabled>
    // Not marked busy (a lasting state; busy can hide content from screen readers).
    expect(saveButton().closest("form")).not.toHaveAttribute("aria-busy");
    // No new writes.
    expect(saveButton()).toBeDisabled();
    submitForm();
    expect(actions.update).toHaveBeenCalledTimes(1);
    // Messages and navigation stay available.
    expect(screen.getByRole("link", { name: "Ver la consulta" })).toHaveAttribute("href", DETAIL_HREF);
    expect(screen.getByRole("link", { name: "Ver consulta" })).toBeInTheDocument();
    // Nothing can be saved any more, so the way out isn't labelled as cancelling an edit.
    expect(screen.getByRole("link", { name: "Volver a la consulta" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cancelar" })).not.toBeInTheDocument();
  });

  it("after a save rejected as CLOSED, «Ver la consulta» asks before discarding local data (blocked question)", async () => {
    actions.update.mockResolvedValueOnce({ ok: false, code: "CLOSED", message: "La consulta está cerrada y es de solo lectura." });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());
    const viewLink = screen.getByRole("link", { name: "Ver la consulta" });

    // Rejected: no navigation, local values kept.
    await userEvent.click(viewLink);
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.blocked);
    expect(navigation.visited).toEqual([]);
    expect(textbox("P — Plan")).toHaveValue("Plan local");

    // Accepted: leaves to the detail.
    await userEvent.click(viewLink);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(navigation.visited).toEqual([DETAIL_HREF]);
  });

  it("STALE_VERSION is unchanged: fields stay editable (only saving is blocked)", async () => {
    actions.update.mockResolvedValueOnce(stale(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Mi plan local");
    await userEvent.click(saveButton());
    expect(textbox("P — Plan")).toBeEnabled();
    expect(saveButton()).toBeDisabled();
  });
});

describe("read-only and leaving", () => {
  it("a CLOSED consultation renders read-only with nothing to save", () => {
    renderForm(consultationDetail({ ...draft, status: "CLOSED", closedAt: new Date(), diagnosis: "D", plan: "P" }));
    expect(textbox("P — Plan")).toBeDisabled();
    expect(saveButton()).toBeDisabled();
  });

  it("links back to the detail without asking when nothing changed", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderForm();
    await userEvent.click(screen.getByRole("link", { name: "Ver consulta" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([DETAIL_HREF]);
  });

  it.each(["Ver consulta", "Cancelar"])("%s with changes saves them first, then leaves, without asking", async (name) => {
    const confirm = vi.spyOn(window, "confirm");
    actions.update.mockResolvedValue(saved(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.click(screen.getByRole("link", { name }));
    await waitFor(() => expect(navigation.visited).toEqual([DETAIL_HREF]));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(actions.update.mock.calls[0][0]).toMatchObject({ plan: "x" });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a save that fails before leaving keeps the user here with the values", async () => {
    actions.update.mockResolvedValue(stale(5));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.click(screen.getByRole("link", { name: "Ver consulta" }));
    await waitFor(() => expect(actions.update).toHaveBeenCalled());
    expect(navigation.visited).toEqual([]);
    expect(textbox("P — Plan")).toHaveValue("x");
  });

  it("warns on unload only with unsaved changes, and stops after a confirmed save", async () => {
    renderForm();
    expect(unloadIsBlocked()).toBe(false);
    await userEvent.type(textbox("P — Plan"), "x");
    expect(unloadIsBlocked()).toBe(true);
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(false);
  });
});

describe("F-1: unload warning while a save or a reload is pending", () => {
  it("warns while a save is pending and stops once it is confirmed", async () => {
    const pending = deferred<Result>();
    actions.update.mockReturnValueOnce(pending.promise);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.click(saveButton());
    expect(saveButton()).toHaveTextContent("Guardando…");
    expect(unloadIsBlocked()).toBe(true);
    await act(async () => pending.resolve(saved(4)));
    expect(unloadIsBlocked()).toBe(false);
  });

  it("removes the listener when the form unmounts while a save is pending", async () => {
    const pending = deferred<Result>();
    actions.update.mockReturnValueOnce(pending.promise);
    const { unmount } = renderForm();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(true);
    unmount();
    expect(unloadIsBlocked()).toBe(false);
    await act(async () => pending.resolve(saved(4)));
  });

  it("warns while a reload is pending and stops once the stored version is loaded", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    actions.update.mockResolvedValueOnce(stale(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Mi plan local");
    await userEvent.click(saveButton());

    const pending = deferred<ConsultationReadResult<ConsultationDetail>>();
    actions.read.mockReturnValueOnce(pending.promise);
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(screen.getByRole("button", { name: "Cargando…" })).toBeDisabled();
    expect(unloadIsBlocked()).toBe(true);
    await act(async () => pending.resolve({ ok: true, data: consultationDetail({ ...draft, version: 4 }) }));
    expect(unloadIsBlocked()).toBe(false);
  });
});

describe("F-2: an UNEXPECTED save is uncertain, and conflicts after an uncertain save stay neutral", () => {
  const unexpected: Result = {
    ok: false,
    code: "UNEXPECTED",
    message: "No se pudo completar la operación. Intenta de nuevo; si el problema continúa, avisa a la administración.",
  };
  const NEUTRAL = "Puede que tu guardado anterior sí se haya aplicado";

  async function uncertainSave() {
    actions.update.mockResolvedValueOnce(unexpected);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());
  }

  it("says it can't confirm (never «try again» or a confirmed error), keeps the data, nothing automatic, recovery offered", async () => {
    await uncertainSave();
    expect(screen.getByRole("status")).toHaveTextContent("No se pudo confirmar el guardado");
    expect(screen.queryByText(/Intenta de nuevo/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(textbox("P — Plan")).toHaveValue("Plan local");
    expect(textbox("P — Plan")).toBeEnabled();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(actions.read).not.toHaveBeenCalled();

    // Explicit recovery: a manual save (expectedVersion) or loading the current version.
    expect(saveButton()).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
  });

  it("a manual retry sends the same values at the same expectedVersion", async () => {
    await uncertainSave();
    actions.update.mockResolvedValueOnce(saved(4));
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenCalledTimes(2);
    expect(actions.update.mock.calls[1][0]).toEqual(actions.update.mock.calls[0][0]);
    expect(actions.update).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 3, plan: "Plan local" });
    expect(screen.getByRole("status")).toHaveTextContent("Borrador guardado");
  });

  it("a conflict on the retry is neutral: values kept, writing blocked, explicit reload offered", async () => {
    await uncertainSave();
    actions.update.mockResolvedValueOnce(stale(4));
    await userEvent.click(saveButton());

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Hay cambios más recientes");
    expect(status).toHaveTextContent(NEUTRAL);
    expect(screen.queryByText(/Otra persona/)).not.toBeInTheDocument();
    expect(textbox("P — Plan")).toHaveValue("Plan local");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cargar versión actual" })).toBeInTheDocument();
    submitForm();
    expect(actions.update).toHaveBeenCalledTimes(2);
  });

  it("a conflict without an earlier uncertain save keeps the domain message", async () => {
    actions.update.mockResolvedValueOnce(stale(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());
    expect(screen.getByRole("status")).toHaveTextContent("Otra persona guardó cambios en esta consulta");
    expect(screen.getByRole("status")).not.toHaveTextContent(NEUTRAL);
  });

  it("a confirmed save settles the uncertainty: a later conflict uses the domain message again", async () => {
    await uncertainSave();
    actions.update.mockResolvedValueOnce(saved(4));
    await userEvent.click(saveButton());

    await userEvent.type(textbox("P — Plan"), " y control");
    actions.update.mockResolvedValueOnce(stale(5));
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenLastCalledWith({ id: FIXTURE_CONSULTATION, expectedVersion: 4, plan: "Plan local y control" });
    expect(screen.getByRole("status")).toHaveTextContent("Otra persona guardó cambios en esta consulta");
    expect(screen.getByRole("status")).not.toHaveTextContent(NEUTRAL);
  });

  it("an explicit reload settles the uncertainty too", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await uncertainSave();
    actions.read.mockResolvedValueOnce({ ok: true, data: consultationDetail({ ...draft, version: 4, plan: "Plan local" }) });
    await userEvent.click(screen.getByRole("button", { name: "Cargar versión actual" }));
    expect(textbox("P — Plan")).toHaveValue("Plan local");

    await userEvent.type(textbox("P — Plan"), " y control");
    actions.update.mockResolvedValueOnce(stale(5));
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenLastCalledWith(expect.objectContaining({ expectedVersion: 4 }));
    expect(screen.getByRole("status")).toHaveTextContent("Otra persona guardó cambios en esta consulta");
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
        <EditConsultationForm detail={draft} />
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

  it("unsaved changes: saved first, then the header link is followed, without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    actions.update.mockResolvedValue(saved(4));
    renderWithHeader();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(headerLink());
    await waitFor(() => expect(navigation.visited).toEqual([QUEUE]));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("while a save is pending, the header link waits for it, then leaves", async () => {
    const pending = deferred<Result>();
    actions.update.mockReturnValueOnce(pending.promise);
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await userEvent.type(textbox("P — Plan"), "x");
    await userEvent.click(saveButton());
    await userEvent.click(headerLink());
    expect(navigation.visited).toEqual([]);
    await act(async () => pending.resolve(saved(4)));
    await waitFor(() => expect(navigation.visited).toEqual([QUEUE]));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("after a confirmed save, the header navigates without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    renderWithHeader();
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());
    expect(unloadIsBlocked()).toBe(false);
    await userEvent.click(headerLink());
    expect(confirm).not.toHaveBeenCalled();
    expect(navigation.visited).toEqual([QUEUE]);
  });
});

/**
 * FIX-01 (B): «Cerrar sesión» is a server-action form in the app shell (not a
 * link), and its client-side redirect never fires beforeunload. Rendered here as
 * a sibling form with a function `action`, like ShellAccountDetails'.
 */
describe("FIX-01: signing out from the app shell", () => {
  const renderWithLogout = (logout: () => void) =>
    render(
      <>
        <form action={logout}>
          <button type="submit">Cerrar sesión</button>
        </form>
        <EditConsultationForm detail={draft} />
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

  it("unsaved changes: saved first, then signs out, without asking", async () => {
    const logout = vi.fn();
    const confirm = vi.spyOn(window, "confirm");
    actions.update.mockResolvedValue(saved(4));
    renderWithLogout(logout);
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(logoutButton());
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("unsaved changes and a slow save: the resubmitted sign-out is not intercepted again (one save, one sign-out)", async () => {
    const logout = vi.fn();
    const slow = deferred<Result>();
    actions.update.mockReturnValueOnce(slow.promise).mockResolvedValue(saved(5));
    renderWithLogout(logout);
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(logoutButton());
    expect(logout).not.toHaveBeenCalled();
    await act(async () => slow.resolve(saved(4)));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    // Give any re-interception time to show up: still one save and one sign-out.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(actions.update).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("the form's own save is never asked about, and after it signing out doesn't ask", async () => {
    const logout = vi.fn();
    const confirm = vi.spyOn(window, "confirm");
    renderWithLogout(logout);
    await userEvent.type(textbox("P — Plan"), "Plan local");
    await userEvent.click(saveButton());
    expect(actions.update).toHaveBeenCalledTimes(1);
    await userEvent.click(logoutButton());
    expect(confirm).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});

describe("closed from another screen while typing (reviewer: «Marcar como atendido» in the queue)", () => {
  it("the autosave finds it CLOSED: the typing stays on screen, locked, with a message to copy it; leaving asks", async () => {
    actions.update.mockResolvedValue({ ok: false, code: "CLOSED", message: "La consulta está cerrada y es de solo lectura." });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Reposo tres días");
    // No click: the debounced autosave runs and the server says it is closed.
    await waitFor(() => expect(actions.update).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("La consulta se cerró desde otra pantalla");
    expect(alert).toHaveTextContent("lo que escribiste aquí después no quedó en la consulta");
    expect(textbox("P — Plan")).toHaveValue("Reposo tres días");
    expect(textbox("P — Plan")).toBeDisabled();
    // Nothing more is sent, and leaving asks before the typing is discarded.
    await userEvent.click(screen.getByRole("link", { name: "Ver la consulta" }));
    expect(confirm).toHaveBeenCalledWith(EDIT_LEAVE_PROMPTS.blocked);
    expect(navigation.visited).toEqual([]);
    expect(actions.update).toHaveBeenCalledTimes(1);
  });
});

describe("autosave", () => {
  it("saves a moment after the last change, with the changed fields only", async () => {
    actions.update.mockResolvedValue(saved(4));
    renderForm();
    await userEvent.type(textbox("P — Plan"), "Control");
    expect(actions.update).not.toHaveBeenCalled();
    await waitFor(() => expect(actions.update).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(actions.update.mock.calls[0][0]).toMatchObject({ plan: "Control", expectedVersion: draft.version });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Borrador guardado a las/));
  });

  it("saves when focus leaves the form", async () => {
    actions.update.mockResolvedValue(saved(4));
    render(
      <>
        <button type="button">Fuera</button>
        <EditConsultationForm detail={draft} />
      </>,
    );
    await userEvent.type(textbox("P — Plan"), "Control");
    await userEvent.click(screen.getByRole("button", { name: "Fuera" }));
    expect(actions.update).toHaveBeenCalledTimes(1);
  });
});

describe("«Marcar como atendido» (visit in consultation)", () => {
  const ENTRY = "00000000-0000-4000-8000-0000000000e1";
  const renderVisit = (detail: ConsultationDetail = draft) => render(<EditConsultationForm detail={detail} visit={{ entryId: ENTRY }} />);
  const finishButton = () => screen.getByRole("button", { name: /Marcar como atendido|Guardando…/ });

  it("replaces «Cerrar consulta»: one button closes the consultation and finishes the visit", () => {
    renderVisit();
    expect(finishButton()).toBeEnabled();
    expect(screen.getByRole("button", { name: "Devolver a la cola" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Cerrar consulta" })).not.toBeInTheDocument();
  });

  it("with required fields blank: lists them, focuses the first, sends nothing", async () => {
    renderVisit(consultationDetail({ ...draft, chiefComplaint: null, diagnosis: null, plan: null }));
    await userEvent.click(finishButton());
    expect(screen.getByText("Faltan datos para cerrar la consulta")).toBeInTheDocument();
    expect(screen.getByText(/Completa: Motivo de consulta, A — Diagnóstico, P — Plan\./)).toBeInTheDocument();
    expect(textbox("Motivo de consulta")).toHaveFocus();
    expect(queueApi.post).not.toHaveBeenCalled();
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("saves the pending changes, then finishes the visit and returns to the queue", async () => {
    const order: string[] = [];
    actions.update.mockImplementation(async () => {
      order.push("save");
      return saved(4);
    });
    queueApi.post.mockImplementation(async (url: string) => {
      order.push(url);
      return { entry: {} };
    });
    renderVisit(consultationDetail({ ...draft, chiefComplaint: "Tos", diagnosis: "Traqueobronquitis" }));
    await userEvent.type(textbox("P — Plan"), "Reposo");
    await userEvent.click(finishButton());
    await waitFor(() => expect(navigation.visited).toEqual(["/cola"]));
    expect(order).toEqual(["save", `/api/queue/entries/${ENTRY}/finish`]);
  });

  it("the server's answer (fields blank on what is stored) is shown and the visit stays", async () => {
    const { ApiRequestError } = await import("@/lib/http/api-client");
    queueApi.post.mockRejectedValue(
      new ApiRequestError("http", 409, "CONSULTATION_INCOMPLETE", { missing: [{ key: "diagnosis", label: "A — Diagnóstico", configurable: false }] }),
    );
    renderVisit(consultationDetail({ ...draft, chiefComplaint: "Tos", diagnosis: "Algo", plan: "Reposo" }));
    await userEvent.click(finishButton());
    expect(await screen.findByText(/Falta: A — Diagnóstico\./)).toBeInTheDocument();
    expect(navigation.visited).toEqual([]);
    expect(finishButton()).toBeEnabled();
  });
});
