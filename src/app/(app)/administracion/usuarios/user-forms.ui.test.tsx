/**
 * The admin and account forms write through useMutation: the real forms, with the server
 * actions mocked. Covers what the move from useActionState could break: the action receives the
 * form's data (not React Query's context), its answer is shown, a failed request says so, and
 * a pending request can't be sent twice.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient as render } from "@/test/query-client";

const actions = vi.hoisted(() => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  setUserActive: vi.fn(),
  sendUserPasswordLink: vi.fn(),
  changeOwnPassword: vi.fn(),
}));
vi.mock("@/lib/users/actions", () => ({
  createUser: actions.createUser,
  updateUser: actions.updateUser,
  setUserActive: actions.setUserActive,
  sendUserPasswordLink: actions.sendUserPasswordLink,
}));
vi.mock("@/lib/auth/password-actions", () => ({ changeOwnPassword: actions.changeOwnPassword }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { EditUserForm } = await import("./[id]/EditUserForm");
const { ActiveToggleForm } = await import("./[id]/ActiveToggleForm");
const { PasswordLinkForm } = await import("./[id]/PasswordLinkForm");
const { CreateUserForm } = await import("./nuevo/CreateUserForm");
const { ChangePasswordForm } = await import("../../cuenta/contrasena/ChangePasswordForm");

const USER_ID = "5b1e6c2a-7d3f-4e8a-9b0c-1d2e3f4a5b6c";
const ROLES = [
  { id: "role-admin", name: "Administración" },
  { id: "role-vet", name: "Médico veterinario" },
];
const USER = { id: USER_ID, name: "Ana Prueba", email: "ana@example.test", active: true, roleId: "role-vet", hasPassword: true };

/** A promise the test resolves when it wants. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});

describe("EditUserForm", () => {
  it("sends the form's fields to the action and shows its answer", async () => {
    actions.updateUser.mockResolvedValue({ success: "Cambios guardados." });
    render(<EditUserForm user={USER} roles={ROLES} />);

    const name = screen.getByRole("textbox", { name: /Nombre completo/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Ana María Prueba");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    expect(actions.updateUser).toHaveBeenCalledTimes(1);
    const [id, prev, formData] = actions.updateUser.mock.calls[0];
    expect(id).toBe(USER_ID);
    expect(prev).toEqual({});
    expect(Object.fromEntries(formData as FormData)).toEqual({ name: "Ana María Prueba", roleId: "role-vet" });
  });

  it("shows field errors and keeps what was typed", async () => {
    actions.updateUser.mockResolvedValue({ error: "Revisa los campos marcados.", fieldErrors: { name: ["Escribe el nombre."] } });
    render(<EditUserForm user={USER} roles={ROLES} />);

    const name = screen.getByRole("textbox", { name: /Nombre completo/ });
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Escribe el nombre.")).toBeInTheDocument();
    expect(screen.getByText("Revisa los campos marcados.")).toBeInTheDocument();
    expect(name).toHaveValue("");
  });

  it("says so when the request fails without an answer", async () => {
    actions.updateUser.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<EditUserForm user={USER} roles={ROLES} />);

    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText(/No se pudo completar/)).toBeInTheDocument();
  });

  it("sends once while the request is pending", async () => {
    const pending = deferred<object>();
    actions.updateUser.mockReturnValue(pending.promise);
    render(<EditUserForm user={USER} roles={ROLES} />);

    const save = screen.getByRole("button", { name: "Guardar cambios" });
    await userEvent.click(save);
    await vi.waitFor(() => expect(actions.updateUser).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: /Guardando/ }));
    pending.resolve({ success: "Cambios guardados." });

    expect(await screen.findByText("Cambios guardados.")).toBeInTheDocument();
    expect(actions.updateUser).toHaveBeenCalledTimes(1);
  });
});

describe("CreateUserForm", () => {
  it("sends the new user's fields and shows the action's errors", async () => {
    actions.createUser.mockResolvedValue({ error: "Ya existe un usuario con ese correo.", fieldErrors: { email: ["Ya existe un usuario con ese correo."] } });
    render(<CreateUserForm roles={ROLES} />);

    await userEvent.type(screen.getByRole("textbox", { name: /Nombre completo/ }), "Luis Prueba");
    await userEvent.type(screen.getByRole("textbox", { name: /Correo electrónico/ }), "luis@example.test");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /Rol/ }), "role-admin");
    await userEvent.click(screen.getByRole("button", { name: "Crear usuario" }));

    expect(await screen.findAllByText("Ya existe un usuario con ese correo.")).not.toHaveLength(0);
    const [prev, formData] = actions.createUser.mock.calls[0];
    expect(prev).toEqual({});
    expect(Object.fromEntries(formData as FormData)).toEqual({ name: "Luis Prueba", email: "luis@example.test", roleId: "role-admin" });
    expect(screen.getByRole("textbox", { name: /Correo electrónico/ })).toHaveValue("luis@example.test");
  });
});

describe("ActiveToggleForm", () => {
  it("deactivates only after the confirmation", async () => {
    actions.setUserActive.mockResolvedValue({ success: "Usuario desactivado." });
    render(<ActiveToggleForm userId={USER_ID} userName="Ana Prueba" active />);

    await userEvent.click(screen.getByRole("button", { name: "Desactivar usuario" }));
    expect(actions.setUserActive).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sí, desactivar" }));

    expect(await screen.findByText("Usuario desactivado.")).toBeInTheDocument();
    expect(actions.setUserActive).toHaveBeenCalledExactlyOnceWith(USER_ID, false);
  });

  it("reactivates an inactive user", async () => {
    actions.setUserActive.mockResolvedValue({ success: "Usuario reactivado." });
    render(<ActiveToggleForm userId={USER_ID} userName="Ana Prueba" active={false} />);

    await userEvent.click(screen.getByRole("button", { name: "Reactivar usuario" }));

    expect(await screen.findByText("Usuario reactivado.")).toBeInTheDocument();
    expect(actions.setUserActive).toHaveBeenCalledExactlyOnceWith(USER_ID, true);
  });
});

describe("PasswordLinkForm", () => {
  it("sends the link for this user only", async () => {
    actions.sendUserPasswordLink.mockResolvedValue({ success: "Enlace enviado." });
    render(<PasswordLinkForm userId={USER_ID} hasPassword disabled={false} />);

    await userEvent.click(screen.getByRole("button", { name: "Enviar enlace para restablecer" }));

    expect(await screen.findByText("Enlace enviado.")).toBeInTheDocument();
    expect(actions.sendUserPasswordLink).toHaveBeenCalledExactlyOnceWith(USER_ID);
  });
});

describe("ChangePasswordForm", () => {
  async function fill() {
    await userEvent.type(screen.getByLabelText(/actual/i), "vieja-clave-123");
    const [password, confirm] = screen.getAllByLabelText(/nueva/i);
    await userEvent.type(password, "nueva-clave-456");
    await userEvent.type(confirm, "nueva-clave-456");
  }

  it("clears the fields after a successful change", async () => {
    actions.changeOwnPassword.mockResolvedValue({ success: "Contraseña actualizada." });
    render(<ChangePasswordForm email="ana@example.test" />);

    await fill();
    await userEvent.click(screen.getByRole("button", { name: /Cambiar contraseña/ }));

    expect(await screen.findByText("Contraseña actualizada.")).toBeInTheDocument();
    expect(screen.getByLabelText(/actual/i)).toHaveValue("");
    const [prev, formData] = actions.changeOwnPassword.mock.calls[0];
    expect(prev).toEqual({});
    expect((formData as FormData).get("username")).toBe("ana@example.test");
  });

  it("keeps the fields when the action rejects the change", async () => {
    actions.changeOwnPassword.mockResolvedValue({ error: "La contraseña actual no es correcta.", fieldErrors: { currentPassword: ["La contraseña actual no es correcta."] } });
    render(<ChangePasswordForm email="ana@example.test" />);

    await fill();
    await userEvent.click(screen.getByRole("button", { name: /Cambiar contraseña/ }));

    expect(await screen.findAllByText("La contraseña actual no es correcta.")).not.toHaveLength(0);
    expect(screen.getByLabelText(/actual/i)).toHaveValue("vieja-clave-123");
  });
});
