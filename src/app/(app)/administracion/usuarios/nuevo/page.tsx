import type { Metadata } from "next";
import Link from "next/link";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { listRoleOptions } from "@/lib/users/queries";
import styles from "../users.module.scss";
import { CreateUserForm } from "./CreateUserForm";

export const metadata: Metadata = { title: "Nuevo usuario · Veterinaria" };

export default async function NewUserPage() {
  await requirePagePermission("users:manage");
  const roles = await listRoleOptions();

  return (
    <main className={styles.page}>
      <Link href={ROUTES.admin.users} className={styles.back}>
        ← Usuarios
      </Link>
      <section className={styles.section} aria-labelledby="new-user-title">
        <h1 id="new-user-title">Nuevo usuario</h1>
        <CreateUserForm roles={roles} />
      </section>
    </main>
  );
}
