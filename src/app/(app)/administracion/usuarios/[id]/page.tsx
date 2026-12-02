import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Avatar, Card, CardHeader, PageContainer, PageHeader } from "@/components/ui";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { PASSWORD_LINK_TTL_HOURS } from "@/lib/auth/password-links";
import { sendUserPasswordLink, setUserActive, updateUser } from "@/lib/users/actions";
import { getUserDetail, listRoleOptions } from "@/lib/users/queries";
import { UserStatusBadge } from "../UserStatusBadge";
import { ActiveToggleForm } from "./ActiveToggleForm";
import { EditUserForm } from "./EditUserForm";
import { PasswordLinkForm } from "./PasswordLinkForm";
import styles from "../users.module.scss";

export const metadata: Metadata = { title: "Editar usuario · Veterinaria" };

/** Description of the «Contraseña» card for each state of the account. */
function passwordDescription(user: { active: boolean; hasPassword: boolean }) {
  if (!user.active) return "Reactívalo para poder enviarle un enlace.";
  if (!user.hasPassword) {
    return `Aún no ha creado su contraseña. La invitación vence a las ${PASSWORD_LINK_TTL_HOURS} horas; reenviarla anula la anterior.`;
  }
  return "Le enviaremos un enlace por correo para que elija una nueva contraseña. Nadie más la conocerá.";
}

export default async function EditUserPage({ params, searchParams }: PageProps<"/administracion/usuarios/[id]">) {
  await requirePagePermission("users:manage");
  const { id } = await params;
  // Set by createUser's redirect: whether the invite email went out.
  const { invitacion: invite } = await searchParams;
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

      {invite === "enviada" && (
        <Alert tone="success" role="status">
          Usuario creado. Le enviamos una invitación a {user.email} para que cree su contraseña.
        </Alert>
      )}
      {invite === "fallida" && (
        <Alert tone="warning" role="alert">
          Usuario creado, pero no se pudo enviar la invitación. Reenvíala desde «Contraseña».
        </Alert>
      )}

      <div className={styles["edit-layout"]}>
        <Card as="section" aria-labelledby="edit-title">
          <CardHeader titleId="edit-title" title="Datos del usuario" />
          <EditUserForm user={user} roles={roles} action={updateUser.bind(null, user.id)} />
        </Card>

        <div className={styles["edit-layout__side"]}>
          <Card as="section" aria-labelledby="password-title">
            <CardHeader titleId="password-title" title="Contraseña" description={passwordDescription(user)} />
            <PasswordLinkForm
              action={sendUserPasswordLink.bind(null, user.id)}
              hasPassword={user.hasPassword}
              disabled={!user.active}
            />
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
