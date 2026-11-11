import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { resetUserPassword, setUserActive, updateUser } from "@/lib/users/actions";
import { getUserDetail, listRoleOptions } from "@/lib/users/queries";
import styles from "../users.module.scss";
import { ActiveToggleForm } from "./ActiveToggleForm";
import { EditUserForm } from "./EditUserForm";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "Editar usuario · Veterinaria" };

export default async function EditUserPage({ params }: PageProps<"/administracion/usuarios/[id]">) {
  await requirePagePermission("users:manage");
  const { id } = await params;
  const [user, roles] = await Promise.all([getUserDetail(id), listRoleOptions()]);
  if (!user) notFound();

  return (
    <main className={styles.page}>
      <Link href={ROUTES.admin.users} className={styles.back}>
        ← Usuarios
      </Link>
      <div className={styles.heading}>
        <div>
          <h1>{user.name}</h1>
          <p className={styles.meta}>{user.email}</p>
        </div>
        <span className={styles.status} data-active={user.active}>
          <span aria-hidden="true">{user.active ? "●" : "○"}</span>
          {user.active ? "Activo" : "Inactivo"}
        </span>
      </div>

      <section className={styles.section} aria-labelledby="edit-title">
        <h2 id="edit-title">Datos y rol</h2>
        <EditUserForm user={user} roles={roles} action={updateUser.bind(null, user.id)} />
      </section>

      <section className={styles.section} aria-labelledby="password-title">
        <h2 id="password-title">Contraseña</h2>
        <ResetPasswordForm action={resetUserPassword.bind(null, user.id)} />
      </section>

      <section className={styles.section} aria-labelledby="status-title">
        <h2 id="status-title">{user.active ? "Desactivar cuenta" : "Reactivar cuenta"}</h2>
        <p>
          {user.active
            ? "La persona dejará de tener acceso. Sus registros y su historial se conservan."
            : "La persona podrá volver a iniciar sesión con su contraseña."}
        </p>
        <ActiveToggleForm
          key={String(user.active)}
          userName={user.name}
          active={user.active}
          action={setUserActive.bind(null, user.id, !user.active)}
        />
      </section>
    </main>
  );
}
