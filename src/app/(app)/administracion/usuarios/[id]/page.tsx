import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar, Card, CardHeader, PageContainer, PageHeader } from "@/components/ui";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { resetUserPassword, setUserActive, updateUser } from "@/lib/users/actions";
import { getUserDetail, listRoleOptions } from "@/lib/users/queries";
import { UserStatusBadge } from "../UserStatusBadge";
import { ActiveToggleForm } from "./ActiveToggleForm";
import { EditUserForm } from "./EditUserForm";
import { ResetPasswordForm } from "./ResetPasswordForm";
import styles from "../users.module.scss";

export const metadata: Metadata = { title: "Editar usuario · Veterinaria" };

export default async function EditUserPage({ params }: PageProps<"/administracion/usuarios/[id]">) {
  await requirePagePermission("users:manage");
  const { id } = await params;
  const [user, roles] = await Promise.all([getUserDetail(id), listRoleOptions()]);
  if (!user) notFound();
  const roleName = roles.find((role) => role.id === user.roleId)?.name;

  return (
    <PageContainer>
      <PageHeader
        back={{ href: ROUTES.admin.users, label: "Usuarios" }}
        media={<Avatar name={user.name} size="lg" />}
        title={user.name}
        description={roleName ? `${user.email} · ${roleName}` : user.email}
        badges={<UserStatusBadge active={user.active} />}
      />

      <div className={styles["edit-layout"]}>
        <Card as="section" aria-labelledby="edit-title">
          <CardHeader titleId="edit-title" title="Datos del usuario" />
          <EditUserForm user={user} roles={roles} action={updateUser.bind(null, user.id)} />
        </Card>

        <div className={styles["edit-layout__side"]}>
          <Card as="section" aria-labelledby="password-title">
            <CardHeader titleId="password-title" title="Contraseña" />
            <ResetPasswordForm action={resetUserPassword.bind(null, user.id)} />
          </Card>

          <Card as="section" aria-labelledby="status-title">
            <CardHeader
              titleId="status-title"
              title="Acceso"
              description={
                user.active
                  ? "Al desactivarlo ya no podrá iniciar sesión. Su historial y sus registros se conservan, y puedes reactivarlo después."
                  : "Está desactivado: no puede iniciar sesión. Al reactivarlo podrá volver a entrar con su contraseña."
              }
            />
            <ActiveToggleForm
              key={String(user.active)}
              userName={user.name}
              active={user.active}
              action={setUserActive.bind(null, user.id, !user.active)}
            />
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
