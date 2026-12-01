/**
 * Shared setup for the clinical integration tests (`*.clinical-db.ts`).
 *
 * `vi.mock` calls can't live here: Vitest hoists them per test file, so each
 * file keeps its own mocks and imports these helpers for the rest.
 * All data is synthetic.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { PatientSpecies } from "@/generated/prisma/enums";
import type { PermissionKey, SessionUser } from "@/lib/auth/types";
import { normalizeText } from "@/lib/text/normalize";
import { assertServerDatabase } from "./test-db-guard";

/**
 * What the fixtures need from a transaction client. Structural on purpose, so
 * a plain, audited or extended (routed) client's transaction all fit.
 */
type FixtureTx = {
  role: { create(args: { data: Prisma.RoleUncheckedCreateInput }): PromiseLike<{ id: string; key: string; name: string }> };
  user: {
    create(args: {
      data: Prisma.UserUncheckedCreateInput;
      select: { id: true; name: true; email: true };
    }): PromiseLike<{ id: string; name: string; email: string }>;
  };
  person: { create(args: { data: Prisma.PersonUncheckedCreateInput }): PromiseLike<{ id: string }> };
  patient: {
    create(args: { data: Prisma.PatientUncheckedCreateInput; select: { id: true } }): PromiseLike<{ id: string }>;
  };
};

type ConnectedClient = {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Prisma.PrismaPromise<T>;
  $disconnect(): Promise<void>;
};

/**
 * Last guard layer: asks the server itself (read-only) which database it is
 * connected to, and aborts the file before any test writes unless it is
 * `expected`: the database returned by assertTestDatabaseUrl for the active
 * profile (veterinaria_test for legacy, the verified veterinaria_itest_<token>
 * for isolated; see src/test/test-db-guard.ts).
 */
export async function assertConnectedToClinicalTestDatabase(client: ConnectedClient, expected: string): Promise<void> {
  const [server] = await client.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (server?.db !== expected) {
    await client.$disconnect();
    assertServerDatabase(server?.db, expected);
  }
}

/** A session user as the services receive it, built for a test. */
export function sessionUser(id: string, name: string, permissions: PermissionKey[]): SessionUser {
  return { id, name, email: `${id}@test.invalid`, active: true, role: { key: "test", name: "Prueba" }, permissions };
}

type PatientOptions = { species?: PatientSpecies; deletedAt?: Date | null };

/**
 * Synthetic role, users (one per label, created in order), owner (Person) and
 * a patient factory, all inside `tx` and unique to this call. `users` maps a
 * label (used in the email) to the user's display name.
 */
export async function seedClinicalBase<const Label extends string>(tx: FixtureTx, users: Record<Label, string>) {
  const tag = randomUUID();
  const role = await tx.role.create({ data: { key: `test-${tag}`, name: "Rol de prueba" } });

  const created = {} as Record<Label, { id: string; name: string; email: string }>;
  for (const [label, name] of Object.entries(users) as [Label, string][]) {
    created[label] = await tx.user.create({
      data: { name, email: `${label}-${tag}@test.invalid`, roleId: role.id },
      select: { id: true, name: true, email: true },
    });
  }
  const createdById = Object.values<{ id: string }>(created)[0].id;

  const owner = await tx.person.create({
    data: {
      firstNames: "Propietario",
      lastNames: "De Prueba",
      nameNorm: normalizeText("Propietario De Prueba"),
      email: `owner-${tag}@test.invalid`,
      phone: "00000000",
      createdById,
    },
  });

  // fileNumber: synthetic, canonical (uppercase) and unique per patient; never an auto `YYYY-n` number.
  let fileSeq = 0;
  const patient = (name: string, { species = PatientSpecies.DOG, deletedAt = null }: PatientOptions = {}) =>
    tx.patient.create({
      data: {
        fileNumber: `T-${tag.slice(0, 8).toUpperCase()}-${++fileSeq}`,
        name,
        nameNorm: normalizeText(name),
        species,
        ownerId: owner.id,
        createdById,
        deletedAt,
      },
      select: { id: true },
    });

  return { role, users: created, patient };
}
