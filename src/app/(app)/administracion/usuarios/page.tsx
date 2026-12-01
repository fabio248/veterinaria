import type { Metadata } from "next";
import Link from "next/link";
import { Can } from "@/components/Can/Can";
import { ButtonLink, PageContainer, PageHeader, Table } from "@/components/ui";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { listUsers } from "@/lib/users/queries";
import { UserStatusBadge } from "./UserStatusBadge";
import styles from "./users.module.scss";

export const metadata: Metadata = { title: "Usuarios · Veterinaria" };

export default async function UsersPage() {
  await requirePagePermission("users:read");
  const users = await listUsers();

  return (
    <PageContainer>
      <PageHeader
        title="Usuarios"
        actions={
          <Can permission="users:manage">
            <ButtonLink href={ROUTES.admin.newUser} iconStart="plus">
              Nuevo usuario
            </ButtonLink>
          </Can>
        }
      />

      <Table caption="Usuarios" captionHidden>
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
                  <Link href={ROUTES.admin.user(user.id)} className={styles["name-link"]}>
                    {user.name}
                  </Link>
                </Can>
              </td>
              <td>{user.email}</td>
              <td>{user.role.name}</td>
              <td>
                <UserStatusBadge active={user.active} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </PageContainer>
  );
}
