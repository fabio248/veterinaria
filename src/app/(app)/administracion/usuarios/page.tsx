import type { Metadata } from "next";
import Link from "next/link";
import { Can } from "@/components/Can/Can";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { listUsers } from "@/lib/users/queries";
import styles from "./users.module.scss";

export const metadata: Metadata = { title: "Usuarios · Veterinaria" };

export default async function UsersPage() {
  await requirePagePermission("users:read");
  const users = await listUsers();

  return (
    <main className={styles.page}>
      <div className={styles.heading}>
        <h1>Usuarios</h1>
        <Can permission="users:manage">
          <Link href={ROUTES.admin.newUser} className={styles.primary}>
            Nuevo usuario
          </Link>
        </Can>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Correo</th>
              <th scope="col">Rol</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <Can permission="users:manage" fallback={user.name}>
                    <Link href={ROUTES.admin.user(user.id)}>{user.name}</Link>
                  </Can>
                </td>
                <td>{user.email}</td>
                <td>{user.role.name}</td>
                <td>
                  <span className={styles.status} data-active={user.active}>
                    <span aria-hidden="true">{user.active ? "●" : "○"}</span>
                    {user.active ? "Activo" : "Inactivo"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
