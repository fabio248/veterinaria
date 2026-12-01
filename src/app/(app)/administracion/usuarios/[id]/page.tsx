import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardHeader, PageContainer, PageHeader } from "@/components/ui";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { resetUserPassword, setUserActive, updateUser } from "@/lib/users/actions";
import { getUserDetail, listRoleOptions } from "@/lib/users/queries";
import { UserStatusBadge } from "../UserStatusBadge";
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
    <PageContainer>
      <PageHeader
        back={{ href: ROUTES.admin.users, label: "Usuarios" }}
        title={user.name}
        description={user.email}
        badges={<UserStatusBadge active={user.active} />}
      />

      <Card as="section" aria-labelledby="edit-title">
        <CardHeader titleId="edit-title" title="Datos y rol" />
        <EditUserForm user={user} roles={roles} action={updateUser.bind(null, user.id)} />
      </Card>

      <Card as="section" aria-labelledby="password-title">
        <CardHeader titleId="password-title" title="Contraseña" />
        <ResetPasswordForm action={resetUserPassword.bind(null, user.id)} />
      </Card>

      <Card as="section" aria-labelledby="status-title">
        <CardHeader
          titleId="status-title"
          title={user.active ? "Desactivar cuenta" : "Reactivar cuenta"}
          description={
            user.active
              ? "La persona dejará de tener acceso. Sus registros y su historial se conservan."
              : "La persona podrá volver a iniciar sesión con su contraseña."
          }
        />
        <ActiveToggleForm
          key={String(user.active)}
          userName={user.name}
          active={user.active}
          action={setUserActive.bind(null, user.id, !user.active)}
        />
      </Card>
    </PageContainer>
  );
}
