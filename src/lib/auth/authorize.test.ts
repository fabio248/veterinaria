import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTES } from "@/lib/routes";
import type { PermissionKey, SessionUser } from "./types";

vi.mock("server-only", () => ({}));

const getCurrentUser = vi.fn<() => Promise<SessionUser | null>>();
vi.mock("./session", () => ({ getCurrentUser: () => getCurrentUser() }));

// Next's redirect() throws to stop rendering; mimic that so control flow matches.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { can, ForbiddenError, requirePagePermission, requirePermission, requireUser, withPermission } =
  await import("./authorize");

function makeUser(permissions: PermissionKey[]): SessionUser {
  return {
    id: "user-1",
    name: "Test",
    email: "test@example.com",
    active: true,
    role: { key: "medico_veterinario", name: "Médico veterinario" },
    permissions,
  };
}

beforeEach(() => {
  getCurrentUser.mockReset();
});

describe("can", () => {
  it("is true only for permissions the user has", () => {
    const user = makeUser(["patients:read"]);
    expect(can(user, "patients:read")).toBe(true);
    expect(can(user, "patients:write")).toBe(false);
  });

  it("ignores the role key", () => {
    const user = { ...makeUser([]), role: { key: "admin", name: "Administración" } };
    expect(can(user, "users:manage")).toBe(false);
  });
});

describe("requireUser", () => {
  it("returns the user when signed in", async () => {
    const user = makeUser([]);
    getCurrentUser.mockResolvedValue(user);
    await expect(requireUser()).resolves.toBe(user);
  });

  it("redirects to login without a session", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(requireUser()).rejects.toThrow(`REDIRECT:${ROUTES.login}`);
  });
});

describe("requirePermission", () => {
  it("returns the user when they have the permission", async () => {
    const user = makeUser(["users:manage"]);
    getCurrentUser.mockResolvedValue(user);
    await expect(requirePermission("users:manage")).resolves.toBe(user);
  });

  it("throws ForbiddenError naming the missing permission", async () => {
    getCurrentUser.mockResolvedValue(makeUser(["patients:read"]));
    const error = await requirePermission("users:manage").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as InstanceType<typeof ForbiddenError>).permission).toBe("users:manage");
  });

  it("redirects to login without a session", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(requirePermission("users:manage")).rejects.toThrow(`REDIRECT:${ROUTES.login}`);
  });
});

describe("requirePagePermission", () => {
  it("redirects to the forbidden page when the permission is missing", async () => {
    getCurrentUser.mockResolvedValue(makeUser([]));
    await expect(requirePagePermission("audit:read")).rejects.toThrow(`REDIRECT:${ROUTES.forbidden}`);
  });
});

describe("withPermission", () => {
  const request = new NextRequest("http://localhost/api/test");
  const handler = vi.fn(async () => new Response("ok"));
  const route = withPermission("patients:write", handler);

  beforeEach(() => handler.mockClear());

  it("responds 401 without a session", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await route(request, {})).status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it("responds 403 without the permission", async () => {
    getCurrentUser.mockResolvedValue(makeUser(["patients:read"]));
    expect((await route(request, {})).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("calls the handler with the user when allowed", async () => {
    const user = makeUser(["patients:write"]);
    getCurrentUser.mockResolvedValue(user);
    expect((await route(request, {})).status).toBe(200);
    expect(handler).toHaveBeenCalledWith(request, {}, user);
  });
});
